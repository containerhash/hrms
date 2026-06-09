const express = require("express");
const path = require("path");
const { sendCareerFormEmailDirect } = require("../../service/careerFormEmailService");
const Logger = require("../../../logger")("careerFormController");

const submitCareerForm = async (req, res) => {
  try {
    const { fullName, address, email, phone, position, message } = req.body;
    
    // Validate required fields
    if (!fullName || !address || !email || !phone) {
      return res.status(400).json({
        success: false,
        message: "Required fields (fullName, address, email, phone) are missing",
      });
    }
    
    // Validate that both CV and cover letter are uploaded
    if (!req.files || !req.files.cv || !req.files.coverLetter) {
      return res.status(400).json({
        success: false,
        message: "Both CV and cover letter are required",
      });
    }
    
    // Validate email format
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      return res.status(400).json({
        success: false,
        message: "Invalid email format",
      });
    }
    
    // Prepare career form data
    const careerFormData = {
      fullName: fullName.trim(),
      address: address.trim(),
      email: email.trim().toLowerCase(),
      phone: phone ? phone.trim() : "Not provided",
      position: position ? position.trim() : "Not specified",
      message: message ? message.trim() : null,
      cvFileName: req.files.cv[0] ? req.files.cv[0].originalname : null,
      cvFile: req.files.cv[0] ? {
        buffer: req.files.cv[0].buffer,
        mimetype: req.files.cv[0].mimetype,
        size: req.files.cv[0].size
      } : null,
      coverLetterFileName: req.files.coverLetter[0] ? req.files.coverLetter[0].originalname : null,
      coverLetterFile: req.files.coverLetter[0] ? {
        buffer: req.files.coverLetter[0].buffer,
        mimetype: req.files.coverLetter[0].mimetype,
        size: req.files.coverLetter[0].size
      } : null,
    };
    
    // Send email
    await sendCareerFormEmailDirect(careerFormData);
    
    Logger.printInfo(`Career form submitted successfully by: ${email}`);
    
    res.status(200).json({
      success: true,
      message: "Career form submitted successfully. We will get in touch if there's a potential fit.",
    });
    
  } catch (error) {
    Logger.printError(`Error submitting career form: ${error.message}`);
    
    if (error.message.includes("Invalid file type")) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
    
    res.status(500).json({
      success: false,
      message: "An error occurred while submitting the career form. Please try again.",
    });
  }
};

module.exports = {
  submitCareerForm,
};
