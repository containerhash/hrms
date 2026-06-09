// const getRankingPrompt = (jobRequirements, resumeInfo) => {
//   let prompt = `
//         You are an expert technical recruiter specializing in AI, automation, and software roles. You have been given the following:

//         Job Requirements:
//         ${jobRequirements}

//         Candidate Resume:
//         ${resumeInfo}

//         Your task is to analyze the resume in relation to the job description and provide a detailed screening report.

//         Focus specifically on how well the candidate matches the core requirements and ideal profile outlined in the job description. Evaluate both technical skill alignment and business-context understanding. Use reasoning grounded in the actual content of the resume and job post – avoid making assumptions.

//         Respond strictly in JSON format with the following structure and do not return empty keys and values for the following json format:

//         {
//           "candidateStrengths": [
//             "List the top strengths or relevant qualifications the candidate brings to the table. Be specific."
//           ],
//           "candidateWeaknesses": [
//             "List areas where the candidate is lacking or mismatched based on the job description. Be specific"
//           ],
//           "matchedSkills": {
//             "technical": ["list of technical skills that match requirements - map the skills to what is mentioned in jobRequirements - only return the matched skills"],
//             "soft": ["list of soft skills that match requirements - map the skills to what is mentioned in jobRequirements - only return the matched skills"]
//           }
//           "riskFactor": {
//             "score": "Low/Medium/High",
//             "worstCaseScenario": "Explain the worst-case scenario if this candidate is hired."
//           },
//           "rewardFactor": {
//             "score": "Low/Medium/High",
//             "bestCaseScenario": "Describe the best-case scenario - what value could this candidate unlock?",
//           },
//           "experienceAnalysis": {
//             "relevantYears": "years of relevant experience",
//             "matchLevel": "how well experience matches (excellent/good/fair/poor)",
//             "details": "brief explanation of experience relevance"
//           },
//           "overallFitRating": in the range of [0,100],
//           "justification": "Explain clearly why this candidate received that score. Reference specific resume content and how it aligns or doesn't with the job description."
//         }

//         Ensure your response is valid JSON format only. Do not include any text before or after the JSON object.
//     `;

//   return prompt;
// };
const getRankingPrompt = (jobRequirements, resumeInfo) => {
  let prompt = `
You are an expert technical recruiter. Analyze the resume against job requirements and return ONLY a valid JSON response.

JOB REQUIREMENTS:
${jobRequirements}

CANDIDATE RESUME:
${resumeInfo}

ANALYSIS RULES:
- Base analysis strictly on provided content
- Do not invent details not explicitly stated
- All scores must be numeric
- Include at least one item in each array
- Return only valid JSON with no additional text
    JSON structure:

Required JSON format:

  {
      "candidateStrengths": [
        "Top strengths and relevant qualifications with direct references to the resume. If there are none, mention relevant strength not found."
      ],
      "candidateWeaknesses": [
        "Mention the gaps or mismatches in skills compared to the job requirements. At least mention 1 weakness instead of returning empty."
      ],
      "skills":{
        "matchedSkills": {
          "technical": [
            "Technical skills explicitly mentioned in both the resume and jobRequirements."
          ]
          "matchScore" : Number (0-100) - provide the match score for the skills
        },
        "unmatchedSkills:{
          "technical": [
            "Unmatched technical skills not neccessary for the job and do not imapct the candidate's core technical fit."
          ]
          },
        "bonusSkills":{
          "technical": [
            "Bonus skills that boosts the candidates profile regarding the job.
          ]
        }
      },
      "riskFactor": {
        "score": "Low | Medium | High",
        "worstCaseScenario": "Realistic negative outcome if this candidate is hired."
      },
      "rewardFactor": {
        "score": "Low | Medium | High",
        "bestCaseScenario": "Potential positive outcome if this candidate is hired."
      },
      "experienceAnalysis": {
        "relevantExperience":{
        "relevantYears": "Numeric years of relevant experience",
        "matchLevel": "excellent | good | fair | poor",
        "details": "Brief reasoning about experience relevance."
      },
        "irrelevantExperience":{
          "irrelevantYears":"Numeric years of irrelevant experience for the job description",
          "details":"Brief explanation of the irrelevant experience against the job description."  
      }
      },
      "overallFitRating": "Integer between 0–100",
      "summary": "Candidate has X skills matching the position. The candidate also has Y additional skills.",
      "justification": "Brief candidate summary focusing on job-relevant information not exceeding more than 300 words.",
      "recommendation": "Proceed to next stage: Yes/No"
  }

SCORING GUIDELINES:
- matchScore: 0-100 based on technical skill overlap
- overallFitRating: 0-100 overall candidate fit
- relevantYears: Count only experience directly applicable to role
- irrelevantYears: Count experience not applicable to role

Only return valid JSON without any additional text.
  `;

  return prompt;
};

const getJobRequirementPrompt = (jobDescription) => {
  const prompt = `
Analyze the following job description and extract structured requirements in JSON format:

Job Description:
${jobDescription}

Please extract and categorize the following information in valid JSON format:
{
  "technicalSkills": ["list of technical skills, programming languages, frameworks, tools"],
  "experience": {
    "yearsRequired": "number of years if specified, or 0 if not mentioned",
    "specificExperience": ["specific types of experience mentioned"]
  },
  "education": {
    "level": "required education level (bachelor, master, phd, etc.)",
    "fields": ["relevant fields of study if mentioned"]
  },
  "responsibilities": ["key job responsibilities"],
  "niceToHave": ["preferred but not required skills/experience"],
  "keywords": ["important keywords and phrases that indicate relevance"]
}

Only return valid JSON without any additional text.
`;
  return prompt;
};

const getResumeInfoPrompt = (resumeText) => {
  const prompt = `
Analyze the following resume and extract structured information in JSON format:

Resume:
${resumeText}

Please extract and categorize the following information in valid JSON format:
{
  "technicalSkills": ["list of technical skills, programming languages, frameworks, tools mentioned"],
  "experience":[
    {
      "position": "job title/role (combine similar positions)",
      "yearsWorked": "number of years in this position/role",
      "keyExperience": ["specific experience, responsibilities, and achievements in this role"]
    }
    "positions": ["job titles held"]
],
  "education": {
    "level": "highest education level achieved",
    "fields": ["fields of study"],
    "institutions": ["educational institutions attended"]
  },
  "certifications": ["professional certifications if any"],
  "projects": ["notable projects or achievements"],
  "keywords": ["important keywords and phrases that show expertise"]
}

Only return valid JSON without any additional text.
`;
  return prompt;
};

module.exports = {
  getRankingPrompt,
  getJobRequirementPrompt,
  getResumeInfoPrompt,
};
