const express = require("express");
const router = express.Router();

const {
  createCategory,
  getAllCategory,
  getCategoryById,
  updateCategory,
  deleteCategory,
} = require("../../controller/PerformanceManagement/ObjectiveCategoryController");

router.post("/", createCategory);
router.get("/", getAllCategory);
router.get("/:id", getCategoryById);
router.put("/:id", updateCategory);
router.delete("/:id", deleteCategory);
module.exports = router;
