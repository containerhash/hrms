const express = require("express");
const router = express.Router();
const {
  getGeneralSettings,
  updateGeneralSettings,
  getObjectiveSettings,
  updateObjectiveSettings,
  getCompetencySettings,
  updateCompetencySettings,
  getReviewSettings,
  updateReviewSettings,
  getMetricSettings,
  updateMetricSettings,
  getAISettings,
  updateAISettings,
} = require("../../controller/PerformanceManagement/PerformanceSettingController");

// General Settings
router.route("/general").get(getGeneralSettings).put(updateGeneralSettings);

// Objective Settings
router.route("/objectives").get(getObjectiveSettings).put(updateObjectiveSettings);

// Competency Settings
router.route("/competencies").get(getCompetencySettings).put(updateCompetencySettings);

// Review Settings
router.route("/reviews").get(getReviewSettings).put(updateReviewSettings);

// Metric Settings
router.route("/metrics").get(getMetricSettings).put(updateMetricSettings);

// AI Settings
router.route("/ai").get(getAISettings).put(updateAISettings);

module.exports = router;
