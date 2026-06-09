const fs = require("fs");
const path = require("path");
const { sendEmail } = require("../Utils/notify");
const Handlebars = require("handlebars");
const projectDir = process.cwd();
const Logger = require("../../logger")("mailService");
const sendWelcomeEmail = async (welcomeEmailModel) => {
  try {
    const templatePath = path.join(
      projectDir,
      "emailTemplate",
      "welcomeEmail.hbs"
    );
    const templateSource = fs.readFileSync(templatePath, "utf-8");
    const welcomeEmailTemplate = Handlebars.compile(templateSource);
    const parsedWelcomeEmailTemplate = welcomeEmailTemplate(welcomeEmailModel);
    await sendEmail(
      "Welcome Email",
      parsedWelcomeEmailTemplate,
      [welcomeEmailModel.email],
      true,
      false
    );
  } catch (error) {
    Logger.printInfo(`Error in sending welcome email: ${error}`);
    throw error;
  }
};

const sendForgotPasswordEmail = async (forgotPasswordEmail) => {
  try {
    const templatePath = path.join(
      projectDir,
      "emailTemplate",
      "forgotEmail.hbs"
    );
    const templateSource = fs.readFileSync(templatePath, "utf-8");
    const forgotEmailTemplate = Handlebars.compile(templateSource);
    const parsedForgotEmailTemplate = forgotEmailTemplate(forgotPasswordEmail);
    await sendEmail(
      "Password Reset Request",
      parsedForgotEmailTemplate,
      [forgotPasswordEmail.email],
      true,
      false
    );
  } catch (error) {
    Logger.printInfo(`Error in sending forgot password email: ${error}`);
    throw error;
  }
};

const sendImportAssetEmail = async (importAssetModel) => {
  try {
    const templatePath = path.join(
      projectDir,
      "emailTemplate",
      "assetImport.hbs"
    );
    const templateSource = fs.readFileSync(templatePath, "utf-8");
    const importAssetEmailTemplate = Handlebars.compile(templateSource);
    const parsedAssetEmailTemplate = importAssetEmailTemplate(importAssetModel);
    await sendEmail(
      "Asset Import Status",
      parsedAssetEmailTemplate,
      importAssetModel.email,
      true,
      false
    );
  } catch (error) {
    Logger.printInfo(`Error in sending asset import email: ${error}`);
    throw error;
  }
};

const sendAssignedSurveyEmail = async (assignedSurveyEmailModel) => {
  try {
    const templatePath = path.join(
      projectDir,
      "emailTemplate",
      "assignSurvey.hbs"
    );
    const templateSource = fs.readFileSync(templatePath, "utf-8");
    const assignedSurveyEmailTemplate = Handlebars.compile(templateSource);
    const parsedAssignedSurveyEmailTemplate = assignedSurveyEmailTemplate(
      assignedSurveyEmailModel
    );
    await sendEmail(
      "Survey Assignment Email",
      parsedAssignedSurveyEmailTemplate,
      [assignedSurveyEmailModel.email],
      true,
      false
    );
  } catch (error) {
    Logger.printInfo(`Error in sending assigned survey email: ${error}`);
    throw error;
  }
};

const sendAssignedObjectiveEmail = async (assignedObjectiveEmailModel) => {
  try {
    const templatePath = path.join(
      projectDir,
      "emailTemplate",
      "assignObjective.hbs"
    );
    const templateSource = fs.readFileSync(templatePath, "utf-8");
    const assignedObjectiveEmailTemplate = Handlebars.compile(templateSource);
    const parsedAssignedObjectiveEmailTemplate = assignedObjectiveEmailTemplate(
      assignedObjectiveEmailModel
    );
    await sendEmail(
      "Objective Assignment Email",
      parsedAssignedObjectiveEmailTemplate,
      [assignedObjectiveEmailModel.email],
      true,
      false
    );
  } catch (error) {
    Logger.printInfo(`Error in sending assigned objective email: ${error}`);
    throw error;
  }
};

const sendAssignedDevelopmentPlanEmail = async (
  assignedDevelopmentPlanEmailModel
) => {
  try {
    const templatePath = path.join(
      projectDir,
      "emailTemplate",
      "assignDevelopmentPlan.hbs"
    );
    const templateSource = fs.readFileSync(templatePath, "utf-8");
    const assignedDevelopmentPlanEmailTemplate =
      Handlebars.compile(templateSource);
    const parsedAssignedDevelopmentPlanEmailTemplate =
      assignedDevelopmentPlanEmailTemplate(assignedDevelopmentPlanEmailModel);
    await sendEmail(
      "DevelopmentPlan Assignment Email",
      parsedAssignedDevelopmentPlanEmailTemplate,
      [assignedDevelopmentPlanEmailModel.email],
      true,
      false
    );
  } catch (error) {
    Logger.printInfo(
      `Error in sending assigned development plan email: ${error}`
    );
    throw error;
  }
};
const sendLeaveNotificationEmail = async (email, message) => {
  try {
    await sendEmail(
      "Leave Approval/Rejection Notification",
      `${message}`,
      [email],
      true,
      false
    );
  } catch (error) {
    Logger.printInfo(`Error in sending leave notification email: ${error}`);
    throw error;
  }
};
const sendLeaveNotificationTOManager = async (
  email,
  message,
  headingMessage
) => {
  try {
    await sendEmail(
      headingMessage || "Leave Application Notification",
      `${message}`,
      [email],
      true,
      false
    );
  } catch (error) {
    Logger.printInfo(`Error in sending leave notification email: ${error}`);
    throw error;
  }
};

const sendAssetExcelImportNotification = async (email, message) => {
  try {
    await sendEmail(
      "Asset Excel Import Report",
      `${message}`,
      [email],
      true,
      false
    );
  } catch (error) {
    Logger.printInfo(`Error in sending leave notification email: ${error}`);
    throw error;
  }
};

const sendCareerFormEmail = async (careerFormData) => {
  try {
    const templatePath = path.join(
      projectDir,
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
      hasCvAttachment: !!(careerFormData.cvFile || careerFormData.cvFileName)
    };
    
    const parsedCareerFormEmailTemplate = careerFormEmailTemplate(templateData);
    
    await sendEmail(
      "New Career Form Submission - Virtuosway",
      parsedCareerFormEmailTemplate,
      ["sushantbro12@gmail.com"],
      true,
      false
    );
  } catch (error) {
    Logger.printInfo(`Error in sending career form email: ${error}`);
    throw error;
  }
};

module.exports = {
  sendWelcomeEmail,
  sendForgotPasswordEmail,
  sendImportAssetEmail,
  sendAssignedSurveyEmail,
  sendAssignedObjectiveEmail,
  sendAssignedDevelopmentPlanEmail,
  sendLeaveNotificationEmail,
  sendLeaveNotificationTOManager,
  sendAssetExcelImportNotification,
  sendCareerFormEmail,
};
