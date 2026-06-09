const express = require("express");
const QuestionTemplateController = require("../../controller/PerformanceManagement/QuestionTemplateController");
const { verifyToken } = require("../../middleware/authentication");

const router = express.Router();

// Apply authentication middleware to all routes
router.use(verifyToken);

// CRUD operations
router.post("/", QuestionTemplateController.createQuestionTemplate);
router.post("/create-or-update", QuestionTemplateController.createOrUpdateQuestionTemplate);
router.get("/", QuestionTemplateController.getQuestionTemplates);
router.get("/available-questions", QuestionTemplateController.getAvailableQuestions);
router.get("/:id", QuestionTemplateController.getQuestionTemplateById);
router.put("/:id", QuestionTemplateController.updateQuestionTemplate);
router.delete("/:id", QuestionTemplateController.deleteQuestionTemplate);

// Special operations
router.post("/:id/generate-questions", QuestionTemplateController.generateQuestionsForTemplate);

module.exports = router;
