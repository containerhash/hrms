const express = require("express");
const router = express.Router();
const reviewCycleController = require("../../controller/PerformanceManagement/ReviewCycleController");

// Generate review cycles for a BS year
router.post("/generate", reviewCycleController.generateReviewCycles);

// Get all review cycles with optional filters
router.get("/", reviewCycleController.getAllReviewCycles);

// Get cycles formatted for dropdown/select
router.get("/dropdown", reviewCycleController.getCyclesForDropdown);

// Get current active cycle
router.get("/active", reviewCycleController.getCurrentActiveCycle);

// Get year information
router.get("/year-info", reviewCycleController.getYearInfo);

// Activate a specific cycle within a review cycle
router.patch("/:cycleId/activate", reviewCycleController.activateCycle);

// Complete a specific cycle within a review cycle
router.patch("/:cycleId/complete", reviewCycleController.completeCycle);

// Update review cycle
router.put("/:cycleId", reviewCycleController.updateReviewCycle);

// Delete review cycle
router.delete("/:cycleId", reviewCycleController.deleteReviewCycle);

module.exports = router;
