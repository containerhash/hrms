const express = require("express");
const router = express.Router();
const {
  createTemplate,
  getTemplates,
  getTemplateById,
  updateTemplate,
  deleteTemplate,
} = require("../../controller/PerformanceManagement/ObjectiveTemplateController");
const {
  verifyToken,
} = require("../../middleware/authentication");

// Template routes
router.post("/templates", verifyToken, createTemplate);
router.get("/templates", verifyToken, getTemplates);
router.get("/templates/:id", verifyToken, getTemplateById);
router.put("/templates/:id", verifyToken, updateTemplate);
router.delete("/templates/:id", verifyToken, deleteTemplate);

module.exports = router;
