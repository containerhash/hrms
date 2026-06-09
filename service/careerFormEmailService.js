const fs = require("fs");
const path = require("path");
const Handlebars = require("handlebars");
const nodemailer = require("nodemailer");
const Logger = require("../../logger")("careerFormEmailService");
const config = require("../config");

const sendCareerFormEmailDirect = async (careerFormData) => {
  try {
    // Create email template
    const templatePath = path.join(
      process.cwd(),
      "emailTemplate",
      "careerFormSubmission.hbs"
    );
    const templateSource = fs.readFileSync(templatePath, "utf-8");
    const careerFormEmailTemplate = Handlebars.compile(templateSource);
    
    // Prepare template data
    const templateData = {
      ...careerFormData,
      submissionDate: new Date().toLocaleDateString(),
      currentYear: new Date().getFullYear(),
      hasCvAttachment: !!(careerFormData.cvFile || careerFormData.cvFileName),
      hasCoverLetterAttachment: !!(careerFormData.coverLetterFile || careerFormData.coverLetterFileName)
    };
    
    const parsedCareerFormEmailTemplate = careerFormEmailTemplate(templateData);
    
    // Create direct nodemailer transporter using SMTP config
    const transporter = nodemailer.createTransport({
      host: config.smtp.host,
      port: config.smtp.port,
      secure: true,
      auth: {
        user: config.smtp.user,
        pass: config.smtp.pass,
      },
    });

    // Prepare email options
    const mailOptions = {
      from: process.env.EMAIL_HOST_USER || config.smtp.user,
      to: "careers@virtuosway.com",
      subject: "New Career Form Submission - Virtuosway",
      html: parsedCareerFormEmailTemplate,
    };

    // Handle CV attachment if present
    if (careerFormData.cvFile && careerFormData.cvFile.buffer) {
      mailOptions.attachments = [
        {
          filename: careerFormData.cvFileName || "CV.pdf",
          content: careerFormData.cvFile.buffer,
          contentType: careerFormData.cvFile.mimetype,
        },
      ];
    }

    // Handle Cover Letter attachment if present
    if (careerFormData.coverLetterFile && careerFormData.coverLetterFile.buffer) {
      if (!mailOptions.attachments) {
        mailOptions.attachments = [];
      }
      mailOptions.attachments.push({
        filename: careerFormData.coverLetterFileName || "CoverLetter.pdf",
        content: careerFormData.coverLetterFile.buffer,
        contentType: careerFormData.coverLetterFile.mimetype,
      });
    }

    // Send email directly
    const info = await transporter.sendMail(mailOptions);
    Logger.printInfo(`Career form email sent successfully: ${info.messageId}`);
    
    return {
      success: true,
      messageId: info.messageId,
    };
    
  } catch (error) {
    Logger.printError(`Error sending career form email: ${error.message}`);
    throw error;
  }
};

module.exports = {
  sendCareerFormEmailDirect,
};
