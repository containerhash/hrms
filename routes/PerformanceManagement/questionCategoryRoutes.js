const express = require('express');
const router = express.Router();
const QuestionCategoryController = require('../../controller/PerformanceManagement/QuestionCategoryController');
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
 * Question Category Routes
 * 
 * API endpoints for managing dynamic question categories.
 * All routes require authentication and admin privileges.
 */

// Get all question categories
router.get('/', auth, isAdmin, QuestionCategoryController.getQuestionCategories);

// Get single question category
router.get('/:id', auth, isAdmin, QuestionCategoryController.getQuestionCategoryById);

// Create new question category
router.post('/', auth, isAdmin, QuestionCategoryController.createQuestionCategory);

// Update question category
router.put('/:id', auth, isAdmin, QuestionCategoryController.updateQuestionCategory);

// Delete question category
router.delete('/:id', auth, isAdmin, QuestionCategoryController.deleteQuestionCategory);

// Update question counts for all categories
router.post('/update-counts', auth, isAdmin, QuestionCategoryController.updateQuestionCounts);

// Reorder categories
router.post('/reorder', auth, isAdmin, QuestionCategoryController.reorderCategories);

module.exports = router;
