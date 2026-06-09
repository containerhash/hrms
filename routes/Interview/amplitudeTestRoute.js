const express = require("express");
const {
  createAmplitudeTest,
  getAllAmplitudeTests,
  getAmplitudeTestById,
  updateAmplitudeTest,
  deleteAmplitudeTest,
  submitTestResult,
  getAllTestResults,
  getTestResultById,
  updateTestResult,
} = require("../../controller/Interview/amplitudeTestController");

const {
  assignTest,
  getTestAssignments,
  getApplicantAssignments,
  updateAssignmentStatus,
  deleteAssignment,
} = require("../../controller/Interview/amplitudeTestAssignmentController");

const { isAdmin } = require("../../permissions");
const { verifyToken } = require("../../middleware/authentication");

const router = express.Router();

// Amplitude Test Routes
router
  .route("/")
  .post(isAdmin, createAmplitudeTest)
  .get(verifyToken, getAllAmplitudeTests);

router
  .route("/:id")
  .get(verifyToken, getAmplitudeTestById)
  .put(verifyToken, isAdmin, updateAmplitudeTest)
  .delete(verifyToken, isAdmin, deleteAmplitudeTest);

// Test Results Routes
router
  .route("/results")
  .post(verifyToken, submitTestResult)
  .get(verifyToken, getAllTestResults);

router
  .route("/results/:id")
  .get(verifyToken, getTestResultById)
  .put(verifyToken, isAdmin, updateTestResult);

// Test Assignment Routes
router.route("/assignments").post(verifyToken, isAdmin, assignTest);

router.route("/assignments/test/:testId").get(verifyToken, getTestAssignments);

router
  .route("/assignments/applicant/:applicantId")
  .get(verifyToken, getApplicantAssignments);

router
  .route("/assignments/:id")
  .put(verifyToken, isAdmin, updateAssignmentStatus)
  .delete(verifyToken, isAdmin, deleteAssignment);

module.exports = router;
