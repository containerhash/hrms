const express = require("express");
const router = express.Router();
const multer = require("multer");
const { submitCareerForm } = require("../../controller/Career/careerFormController");

// Configure multer for file uploads
const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    const allowedTypes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "text/plain",
    ];
    
    if (allowedTypes.includes(file.mimetype)) {
      cb(null, true);
    } else {
      cb(new Error("Invalid file type. Only PDF, DOC, DOCX, and TXT files are allowed."), false);
    }
  },
});

// POST /api/career-form-submit
router.post("/career-form-submit", upload.fields([{name: 'cv'}, {name: 'coverLetter'}]), submitCareerForm);

module.exports = router;
