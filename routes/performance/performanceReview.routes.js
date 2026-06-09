const express = require("express");
const router = express.Router();
const PerformanceReviewController = require("../../controller/PerformanceManagement/PerformanceReviewController");

// --- Template Management ---
router.post("/templates", PerformanceReviewController.createTemplate);
router.get("/templates", PerformanceReviewController.getTemplates);
router.patch("/templates/:templateId", PerformanceReviewController.updateTemplate);
router.delete("/templates/:templateId", PerformanceReviewController.deleteTemplate);

// --- Settings ---
router.get("/settings", PerformanceReviewController.getSettings);
router.post("/settings", PerformanceReviewController.updateSettings);

// --- Review Assignment ---
router.get("/my-reviews", PerformanceReviewController.getMyReviews);
router.post("/assign", PerformanceReviewController.assignReviews);
router.get("/assigned", PerformanceReviewController.getAssignedReviews);
router.patch("/assigned/:reviewId", PerformanceReviewController.updateAssignedReview);
router.delete("/assigned/:reviewId", PerformanceReviewController.deleteAssignedReview);

// --- Feedback ---
router.get("/feedbacks", PerformanceReviewController.getFeedbacks);
router.get("/details/:reviewId", PerformanceReviewController.getReviewDetails);
router.post("/submit/:reviewId", PerformanceReviewController.submitReviewFeedback);

// --- Analytics & Overview ---
router.get("/stats/overview", PerformanceReviewController.getOverviewStats);
router.post("/initiate", PerformanceReviewController.initiateCycle);

// --- Manager Specific ---
router.get("/manager/stats", PerformanceReviewController.getManagerOverviewStats);
router.get("/manager/tasks", PerformanceReviewController.getManagerReviewTasks);
router.get("/manager/past", PerformanceReviewController.getManagerPastReviews);
router.get("/manager/team-competencies", PerformanceReviewController.getManagerTeamCompetencies);

// --- Acknowledgment Workflow ---
router.post("/:reviewId/acknowledge", PerformanceReviewController.acknowledgeReview);
router.post("/:reviewId/resolve-dispute", PerformanceReviewController.resolveDispute);
router.post("/:reviewId/mark-acknowledgment", PerformanceReviewController.markForAcknowledgment);

module.exports = router;
