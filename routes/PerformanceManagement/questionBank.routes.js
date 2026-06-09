const express = require("express");
const router = express.Router();
const QuestionBankController = require("../../controller/PerformanceManagement/QuestionBankController");
const { verifyToken } = require("../../middleware/authentication");

const auth = verifyToken;
const isAdmin = (req, res, next) => {
    if (req.user && (req.user.role === 'ADMIN' || req.user.role === 'admin')) {
        next();
    } else {
        return res.status(403).json({ success: false, message: "Access denied. Admin only." });
    }
};

/**
 * Question Bank Routes
 * 
 * Base path: /api/performance/question-bank
 */

// Get all questions with filtering (accessible by all authenticated users)
router.get("/", auth, QuestionBankController.getQuestions);

// Get question statistics (admin only)
router.get("/stats", auth, isAdmin, QuestionBankController.getQuestionStats);

// Get questions by competency
router.get("/by-competency/:competencyId", auth, QuestionBankController.getQuestionsByCompetency);

// Select questions for a review (admin only - used during review assignment)
router.get("/select/:employeeId", auth, isAdmin, QuestionBankController.selectQuestionsForReview);

// Get a single question by ID
router.get("/:id", auth, QuestionBankController.getQuestionById);

// Create a new question (admin only)
router.post("/", auth, isAdmin, QuestionBankController.createQuestion);

// Bulk create questions (admin only)
router.post("/bulk", auth, isAdmin, QuestionBankController.bulkCreateQuestions);

// Update a question (admin only)
router.put("/:id", auth, isAdmin, QuestionBankController.updateQuestion);

// Delete a question (admin only)
router.delete("/:id", auth, isAdmin, QuestionBankController.deleteQuestion);

module.exports = router;
