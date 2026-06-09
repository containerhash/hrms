const { GEMINI_KEY } = require("./../../config");
const { GoogleGenAI } = require("@google/genai");
// const { getDocument } = require("pdfjs-dist/legacy/build/pdf.mjs");
const Tesseract = require("tesseract.js");
const pdf = require("pdf-parse");
const docx = require("word-extractor");
const fs = require("fs");
const pdfjsLib = require("pdfjs-dist/legacy/build/pdf.js");
const { createCanvas } = require("canvas");

// "pdf-parse": "^1.1.1",
//pdfjs dist: "^5.4.54"

const {
  getRankingPrompt,
  getResumeInfoPrompt,
  getJobRequirementPrompt,
} = require("./prompts/resumeRankingPrompt.js");

class ResumeRanker {
  constructor(model) {
    this.llm = null;
    this.resume = "";
    this.model = model;
    this.apiKey = GEMINI_KEY;
  }

  // async extractPDF(pdfPath) {
  //   try {
  //     const dataBuffer = fs.readFileSync(pdfPath);
  //     const data = await pdf(dataBuffer);
  //     console.log("path::", pdfPath);
  //     console.log("type of content:: ", typeof data.text);
  //     console.log(JSON.stringify(data.text));
  //     console.log("length of content:: ", data.text.length);
  //     console.log("Resume Contents::", data.text);

  //     this.resume = data.text;
  //   } catch (error) {
  //     console.log("Error processing PDF:", error);
  //     throw error;
  //   }
  // }

  async extractPDF(pdfPath) {
    const data = new Uint8Array(fs.readFileSync(pdfPath));
    const loadingTask = pdfjsLib.getDocument({
      data: data,
      verbosity: 0,
      disableFontFace: true, // Skip font loading for text extraction
      useSystemFonts: false,
    });
    const pdfDoc = await loadingTask.promise;

    let fullText = "";
    for (let i = 1; i <= pdfDoc.numPages; i++) {
      const page = await pdfDoc.getPage(i);
      const textContent = await page.getTextContent();
      const pageText = textContent.items.map((i) => i.str).join(" ");
      fullText += pageText + "\n";
    }

    // console.log("content:", );
    const resumeLength = fullText.trim().length;

    if (resumeLength > 30) {
      this.resume = fullText;
    } else {
      const data = await this.extractTextFromImage(pdfPath);
      this.resume = data;
    }
  }

  async extractTextFromImage(pdfPath) {
    // Read PDF file
    const pdfBuffer = fs.readFileSync(pdfPath);
    const data = new Uint8Array(pdfBuffer);

    // Load PDF document
    // const loadingTask = pdfjsLib.getDocument({ data });
    const loadingTask = pdfjsLib.getDocument({
      data: data,
      verbosity: 0, // Suppress warnings
      standardFontDataUrl: null, // Disable standard fonts
      disableFontFace: true, // Don't use @font-face
      useSystemFonts: false, // Don't load system fonts
    });
    const pdfDoc = await loadingTask.promise;

    let fullText = "";

    // Process each page
    for (let pageNum = 1; pageNum <= pdfDoc.numPages; pageNum++) {
      console.log(`Processing page ${pageNum}/${pdfDoc.numPages}...`);

      const page = await pdfDoc.getPage(pageNum);
      const viewport = page.getViewport({ scale: 2.0 }); // Higher scale = better quality

      // Create canvas
      const canvas = createCanvas(viewport.width, viewport.height);
      const context = canvas.getContext("2d");

      // Render PDF page to canvas
      await page.render({
        canvasContext: context,
        viewport: viewport,
      }).promise;

      // Convert canvas to image buffer
      const imageBuffer = canvas.toBuffer("image/png");

      // OCR the image
      const {
        data: { text },
      } = await Tesseract.recognize(imageBuffer, "eng");
      fullText += text + "\n";

      // console.log(fullText);
    }

    return fullText;
  }
  async extractDocx(docxPath) {
    const extractor = new docx();
    const extracted = extractor.extract(docxPath);

    extracted.then(function (doc) {
      this.resume = doc.getBody();
    });
  }

  initializeModel() {
    this.llm = new GoogleGenAI({
      apiKey: GEMINI_KEY,
    });
  }

  async extractResumeInfo(resumeText) {
    const prompt = getResumeInfoPrompt(resumeText);
    const response = await this.llm.models.generateContent({
      model: this.model,
      contents: prompt,
      config: {
        temperature: 0,
      },
    });

    return this.parseResumeRankResult(
      response.candidates[0].content.parts[0].text
    );
  }

  async extractJobRequirements(jobDescription) {
    const prompt = getJobRequirementPrompt(jobDescription);
    const response = await this.llm.models.generateContent({
      model: this.model,
      contents: prompt,
      config: {
        temperature: 0,
      },
    });

    const requirements = this.parseResumeRankResult(
      response.candidates[0].content.parts[0].text
    );

    return requirements;
  }

  async rankResume(jobDescription, resumePath, isPDF) {
    this.initializeModel();
    if (isPDF) {
      await this.extractPDF(resumePath);
    } else {
      // extract docx
      await this.extractDocx(resumePath);
    }

    const [jobRequirements, resumeInfo] = await Promise.all([
      this.extractJobRequirements(JSON.stringify(jobDescription)),
      this.extractResumeInfo(this.resume),
    ]);

    // console.log("Job Requirements from Model::");
    // console.log(jobRequirements);
    // console.log("Resume Information from Model::");
    // console.log(resumeInfo);

    const content = getRankingPrompt(
      JSON.stringify(jobRequirements),
      JSON.stringify(resumeInfo)
    );

    const response = await this.llm.models.generateContent({
      model: this.model,
      contents: content,
      config: {
        temperature: 0,
      },
    });

    let resumeScore = this.parseResumeRankResult(
      response.candidates[0].content.parts[0].text
    );

    // return this.parseResumeRankResult(response.text);
    resumeScore = this.calculateWeightedScore(resumeScore);
    return resumeScore;
  }

  parseResumeRankResult(response) {
    let cleanedText = "";
    if (response.includes("```json")) {
      cleanedText = response
        .replace(/```json\n/, "") // Remove opening ```json
        .replace(/\n```$/, ""); // Remove closing ```
    } else {
      cleanedText = response;
    }

    const parsedResponse = JSON.parse(cleanedText);
    return parsedResponse;
  }

  calculateWeightedScore(resumeScore) {
    // calculate weighted score
    const experience = {
      excellent: 100,
      good: 75,
      fair: 50,
      poor: 15,
    };
    const riskFactor = {
      High: -100,
      Medium: 10,
      Low: 100,
    };
    const rewardFactor = {
      High: 100,
      Medium: 30,
      Low: -100,
    };
    const { expWeight, skillWeight, rewardWeight, riskWeight, llmWeight } = {
      expWeight: 0.2,
      skillWeight: 0.3,
      rewardWeight: 0.1,
      riskWeight: 0.2,
      llmWeight: 0.2,
    };

    const expScore =
      expWeight *
      experience[
      resumeScore["experienceAnalysis"]["relevantExperience"]["matchLevel"]
      ];

    const skillScore =
      skillWeight *
      parseFloat(resumeScore["skills"]["matchedSkills"]["matchScore"]);

    const rewardScore =
      rewardWeight * rewardFactor[resumeScore["rewardFactor"]["score"]];

    const riskScore =
      riskWeight * riskFactor[resumeScore["riskFactor"]["score"]];

    const llmScore = llmWeight * parseFloat(resumeScore["overallFitRating"]);

    let score = expScore + skillScore + rewardScore + riskScore + llmScore;

    if (score < 0) {
      score = 0;
    } else if (score > 100) {
      score = 100;
    }

    const scoreBreakdown = {
      experience: expScore,
      skill: skillScore,
      llm: llmScore,
      risk: riskScore,
      reward: rewardScore,
    };

    resumeScore["scoreBreakdown"] = scoreBreakdown;
    resumeScore["overallFitRating"] = score;
    return resumeScore;
  }
}

module.exports = ResumeRanker;

//new ResumeRanker().extractPDF(
//"D:\\Vituosway\\hr_web_backend\\public\\resume\\resume_Subham_Adhikari_CV.pdf_1762836152701.pdf"
//);
// new ResumeRanker().extractTextFromImage(
//   "D:\\Vituosway\\hr_web_backend\\public\\resume\\resume_Subham_Adhikari_CV.pdf_1762836152701.pdf"
// );
// new ResumeRanker().extractText(
//   "D:\\Vituosway\\hr_web_backend\\public\\resume\\resume_resume_CV.pdf_1762758273225.pdf_1762836414219.pdf"
// );
// new ResumeRanker().extractTextFromImage(
//   "D:\\Vituosway\\hr_web_backend\\public\\resume\\resume_resume_CV.pdf_1762758273225.pdf_1762836414219.pdf"
// );
