const express = require("express");
const multer = require("multer");
const path = require("path");
const {
  createApplicant,
  searchApplicant,
  deleteApplicant,
  getApplicant,
  updateApplicantStatus,
  getApplicantById,
  getResume,
  getApplicationByJob,
} = require("../../controller/Jobs/applicantController");

const onboardingRouter = require('./onboardingRoute');
const { sendRejectionMail } = require("../../controller/Jobs/applicantMailController");
const { confirmationEmail } = require("../../controller/Employee/confirmationMail");
const { verifyToken } = require("../../middleware/authentication");
const { getApplicantProfileById } = require("../../controller/Jobs/applicantProfileController");
const { getApplicantTimeline } = require("../../controller/Jobs/applicantTimelineController");
const { mergeApplicants } = require("../../controller/Jobs/applicantMergeController");

const { MegaS3Storage } = require("../../../mega-s3-storage");
const megaStorage = new MegaS3Storage();

const uploadToMega = async (req, res, next) => {
  try {
    const fs = require('fs');
    if (req.files && req.files.resume && req.files.resume[0]) {
      const resumeFile = req.files.resume[0];
      const resumeKey = `cv/resume/resume_${Date.now()}_${resumeFile.originalname.replace(/\s+/g, '_')}`;

      const resumeResult = await megaStorage.uploadFile(
        resumeKey,
        fs.createReadStream(resumeFile.path),
        'application/pdf',
        {
          'original-name': resumeFile.originalname,
          'upload-type': 'applicant-resume',
          'applicant-email': req.body.email || 'unknown'
        }
      );

      req.megaFiles = req.megaFiles || {};
      req.megaFiles.resume = {
        key: resumeResult.key,
        url: resumeResult.url,
        etag: resumeResult.etag,
        originalName: resumeFile.originalname,
        size: resumeFile.size,
        localPath: resumeFile.path
      };
    }

    if (req.files && req.files.coverletter && req.files.coverletter[0]) {
      const coverLetterFile = req.files.coverletter[0];
      const coverLetterKey = `cv/coverletter/coverletter_${Date.now()}_${coverLetterFile.originalname.replace(/\s+/g, '_')}`;

      const coverLetterResult = await megaStorage.uploadFile(
        coverLetterKey,
        fs.createReadStream(coverLetterFile.path),
        'application/pdf',
        {
          'original-name': coverLetterFile.originalname,
          'upload-type': 'applicant-coverletter',
          'applicant-email': req.body.email || 'unknown'
        }
      );

      req.megaFiles = req.megaFiles || {};
      req.megaFiles.coverletter = {
        key: coverLetterResult.key,
        url: coverLetterResult.url,
        etag: coverLetterResult.etag,
        originalName: coverLetterFile.originalname,
        size: coverLetterFile.size,
        localPath: coverLetterFile.path
      };
    }

    next();
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: 'Failed to upload files to storage',
      error: error.message
    });
  }
};

const fs = require('fs');
const uploadDir = path.join(process.cwd(), 'uploads');
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    cb(null, `${Date.now()}-${file.originalname.replace(/\s+/g, '_')}`);
  }
});

const upload = multer({
  storage: storage,
  fileFilter: (req, file, cb) => {
    if (file.mimetype === "application/pdf") {
      cb(null, true);
    } else {
      cb(new Error("Invalid file type, only PDF is allowed!"), false);
    }
  },
  limits: {
    fileSize: 5 * 1024 * 1024, // 5MB limit
  }
});

const router = express.Router();

router.post(
  "/apply",
  upload.fields([
    { name: "resume", maxCount: 1 },
    { name: "coverletter", maxCount: 1 },
  ]),
  uploadToMega,
  createApplicant
);

router.use('/onboarding', onboardingRouter);

router.get("/", verifyToken, getApplicant);
router.get("/jobpostion", verifyToken, getApplicationByJob);
const Logger = require("../../../logger")("applicantRoute.js");

// Generate direct resume link for admins
router.get("/resume-link/:id", verifyToken, async (req, res) => {
  try {
    const applicantModel = require("../../model/Jobs/Applicant");
    const applicant = await applicantModel.findById(req.params.id);

    if (!applicant) {
      return res.status(404).json({ success: false, message: 'Applicant not found' });
    }

    const baseUrl = process.env.URL || `${req.protocol}://${req.get('host')}`;
    const downloadUrl = `${baseUrl.endsWith('/') ? baseUrl.slice(0, -1) : baseUrl}/api/applicant/resume/${req.params.id}`;

    res.json({
      success: true,
      downloadUrl: downloadUrl,
      applicantName: applicant.fullName,
      resumeType: applicant.resume && applicant.resume.key ? 'MEGA.io Cloud' : 'Local Storage'
    });

  } catch (error) {
    Logger.printError('Error generating resume link: ' + error.message);
    res.status(500).json({ success: false, message: 'Failed to generate link', error: error.message });
  }
});

// RESUME DOWNLOAD (Supports Cloud and Local Fallback)
router.get("/resume/:id", async (req, res) => {
  try {
    const applicantModel = require("../../model/Jobs/Applicant");
    const applicant = await applicantModel.findById(req.params.id);

    if (!applicant || !applicant.resume) {
      return res.status(404).json({ success: false, message: 'Resume not found' });
    }

    const { MegaS3Storage } = require('../../../mega-s3-storage');
    const megaStorage = new MegaS3Storage();

    try {
      const fileKey = (typeof applicant.resume === 'object') ? applicant.resume.key : applicant.resume;
      const originalName = (typeof applicant.resume === 'object') ? applicant.resume.originalName : null;

      const fileData = await megaStorage.findAndGet(fileKey, ['cv/resume/'], originalName);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${originalName || fileKey || 'resume.pdf'}"`);
      res.setHeader('Content-Length', fileData.contentLength || 0);
      return fileData.body.pipe(res);

    } catch (cloudError) {
      Logger.printInfo(`Mega retrieval failed, checking local fallback for: ${req.params.id}`);
    }

    const filename = (typeof applicant.resume === 'string')
      ? applicant.resume
      : (applicant.resume.originalName || (typeof applicant.resume.key === 'string' ? applicant.resume.key.split('/').pop() : null));

    if (filename) {
      const fs = require('fs');
      const path = require('path');
      const resumePath = path.join(process.cwd(), 'public', 'resume', filename);

      if (fs.existsSync(resumePath)) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
        return fs.createReadStream(resumePath).pipe(res);
      }
    }

    return res.status(404).json({ success: false, message: 'File not found' });

  } catch (error) {
    Logger.printError('Resume download error: ' + error.message);
    res.status(500).json({ success: false, message: 'Failed to download resume', error: error.message });
  }
});

// COVER LETTER DOWNLOAD (Supports Cloud and Local Fallback)
router.get("/coverletter/:id", async (req, res) => {
  try {
    const applicantModel = require("../../model/Jobs/Applicant");
    const applicant = await applicantModel.findById(req.params.id);
    if (!applicant || !applicant.coverletter) return res.status(404).json({ success: false, message: 'Cover letter not found' });

    const { MegaS3Storage } = require('../../../mega-s3-storage');
    const megaStorage = new MegaS3Storage();

    try {
      const fileKey = (typeof applicant.coverletter === 'object') ? applicant.coverletter.key : applicant.coverletter;
      const originalName = (typeof applicant.coverletter === 'object') ? applicant.coverletter.originalName : null;

      const fileData = await megaStorage.findAndGet(fileKey, ['cv/coverletter/'], originalName);

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `inline; filename="${originalName || fileKey || 'coverletter.pdf'}"`);
      res.setHeader('Content-Length', fileData.contentLength || 0);
      return fileData.body.pipe(res);

    } catch (cloudError) {
      Logger.printInfo(`Mega cover letter retrieval failed, checking local fallback for: ${req.params.id}`);
    }

    // Local storage fallback
    const filename = (typeof applicant.coverletter === 'string')
      ? applicant.coverletter
      : (applicant.coverletter.originalName || (typeof applicant.coverletter.key === 'string' ? applicant.coverletter.key.split('/').pop() : null));

    if (filename) {
      const fs = require('fs');
      const path = require('path');
      const coverletterPath = path.join(process.cwd(), 'public', 'coverletter', filename);

      if (fs.existsSync(coverletterPath)) {
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${filename}"`);
        return fs.createReadStream(coverletterPath).pipe(res);
      }
    }

    return res.status(404).json({ success: false, message: 'File not found' });

  } catch (error) {
    Logger.printError('Cover letter download error: ' + error.message);
    res.status(500).json({ success: false, message: 'Failed to download cover letter', error: error.message });
  }
});

// Helper for frontend to get cover letter display URL
router.get("/coverletter-url/:id", verifyToken, async (req, res) => {
  try {
    const applicantModel = require("../../model/Jobs/Applicant");
    const applicant = await applicantModel.findById(req.params.id);
    if (!applicant || !applicant.coverletter) return res.status(404).json({ success: false, message: 'Cover letter not found' });

    const baseUrl = process.env.URL || `${req.protocol}://${req.get('host')}`;
    const API_URL = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const coverletterUrl = `${API_URL}api/applicant/coverletter/${req.params.id}`;

    return res.json({ success: true, coverletterUrl });
  } catch (error) {
    Logger.printError('Cover letter URL generation failed: ' + error.message);
    res.status(500).json({ success: false, message: 'Failed to get URL', error: error.message });
  }
});

// Legacy token-based download
router.get("/resume-download/:token", async (req, res) => {
  try {
    const tempTokens = global.tempTokens || new Map();
    const tokenData = tempTokens.get(req.params.token);

    if (!tokenData || tokenData.expiry < Date.now()) {
      return res.status(401).json({ success: false, message: 'Invalid or expired link' });
    }

    const applicantModel = require("../../model/Jobs/Applicant");
    const applicant = await applicantModel.findById(tokenData.applicantId);
    if (!applicant) return res.status(404).json({ success: false, message: 'Applicant not found' });

    const downloadUrl = `${req.protocol}://${req.get('host')}/api/applicant/resume/${applicant._id}`;
    res.redirect(downloadUrl);
    tempTokens.delete(req.params.token);

  } catch (error) {
    Logger.printError('Token download failed: ' + error.message);
    res.status(500).json({ success: false, message: 'Download failed', error: error.message });
  }
});

// Helper for frontend to get display URL
router.get("/resume-url/:id", verifyToken, async (req, res) => {
  try {
    const applicantModel = require("../../model/Jobs/Applicant");
    const applicant = await applicantModel.findById(req.params.id);
    if (!applicant || !applicant.resume) return res.status(404).json({ success: false, message: 'Resume not found' });

    const baseUrl = process.env.URL || `${req.protocol}://${req.get('host')}`;
    const API_URL = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
    const resumeUrl = `${API_URL}api/applicant/resume/${req.params.id}`;

    return res.json({ success: true, resumeUrl });
  } catch (error) {
    Logger.printError('URL generation failed: ' + error.message);
    res.status(500).json({ success: false, message: 'Failed to get URL', error: error.message });
  }
});

router.get("/:id", verifyToken, getApplicantById);
router.delete("/:id", verifyToken, deleteApplicant);
router.patch("/:id", verifyToken, updateApplicantStatus);
router.post("/merge", verifyToken, mergeApplicants);
router.get("/searchApplicant/:firstName", verifyToken, searchApplicant);
router.get("/profile/:id", verifyToken, getApplicantProfileById);
router.get("/timeline/:id", verifyToken, getApplicantTimeline);
router.post("/sendEmail", confirmationEmail);
router.post("/send-rejection-mail/:id", verifyToken, sendRejectionMail);

module.exports = router;
