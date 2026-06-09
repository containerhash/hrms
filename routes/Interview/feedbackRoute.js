const express = require("express");
const {
  createFeedback,
  getAllFeedbacks,
  getFeedbackByInterview,
  updateFeedback,
  deleteFeedback,
} = require("../../controller/Interview/feedbackController");
const { isAuthenticated, isAdmin } = require("../../permissions");
const { verifyToken } = require("../../middleware/authentication");

const router = express.Router();

router.route("/").post(verifyToken, isAdmin, createFeedback);
router.route("/").get(verifyToken, isAdmin, getAllFeedbacks);
router.route("/:interviewId").get(verifyToken, isAdmin, getFeedbackByInterview);
router.route("/:id").put(verifyToken, isAdmin, updateFeedback);
router.route("/:id").delete(verifyToken, isAdmin, deleteFeedback);

module.exports = router;
