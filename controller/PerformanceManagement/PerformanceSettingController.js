const {
  PerformanceManagementSetting,
} = require("../../model/PerformanceManagement/Settings/PerformanceManagementSetting");

const Logger = require("./../../../logger")("PerformanceSettingController.js");

// Import review cycle controller for auto-generation
const ReviewCycleController = require("../PerformanceManagement/ReviewCycleController");

// Helper function for modular settings
const getSettingSection = async (sectionKey, req, res, name) => {
  try {
    const settingsDoc = await PerformanceManagementSetting.findOne({});
    if (!settingsDoc) {
      const defaultDoc = new PerformanceManagementSetting();
      res.status(200).json({
        message: `${name} settings fetched successfully`,
        settings: defaultDoc[sectionKey] || {},
      });
      return;
    }
    res
      .status(200)
      .json({
        message: `${name} settings fetched successfully`,
        settings: settingsDoc[sectionKey],
      });
  } catch (e) {
    Logger.printError(e, req);
    res
      .status(400)
      .json({ message: `Error fetching ${name} settings`, error: e.message });
  }
};

const updateSettingSection = async (sectionKey, req, res, name) => {
  try {
    // Create dot notation paths for nested properties
    const updateObj = {};
    Object.keys(req.body).forEach((key) => {
      updateObj[`${sectionKey}.${key}`] = req.body[key];
    });

    // First try to find existing document
    let settingsDoc = await PerformanceManagementSetting.findOne({});

    if (!settingsDoc) {
      // Create new document with only the section being updated
      settingsDoc = new PerformanceManagementSetting();
      settingsDoc[sectionKey] = req.body;
      await settingsDoc.save();
    } else {
      // Update existing document
      Object.assign(settingsDoc[sectionKey], req.body);
      await settingsDoc.save();
    }

    res.status(200).json({
      message: `${name} settings updated successfully`,
      settings: settingsDoc[sectionKey],
    });
  } catch (e) {
    Logger.printError(e, req);
    res
      .status(400)
      .json({ message: `Error updating ${name} settings`, error: e.message });
  }
};

// General Settings
const getGeneralSettings = (req, res) =>
  getSettingSection("general", req, res, "General");

const updateGeneralSettings = async (req, res) => {
  try {
    // Create dot notation paths for nested properties
    const updateObj = {};
    Object.keys(req.body).forEach((key) => {
      updateObj[`${key}`] = req.body[key];
    });

    // First try to find existing document
    let settingsDoc = await PerformanceManagementSetting.findOne({});

    if (!settingsDoc) {
      // Create new document with only the section being updated
      settingsDoc = new PerformanceManagementSetting();
      settingsDoc.general = req.body;
      await settingsDoc.save();
    } else {
      // Update existing document
      Object.assign(settingsDoc.general, req.body);
      await settingsDoc.save();
    }

    // Auto-generate review cycles if frequency was updated
    if (
      req.body.reviewCycle &&
      req.body.reviewCycle.frequency &&
      req.body.reviewCycle.cycleStartDate
    ) {
      try {
        await ReviewCycleController.generateCyclesOnConfigSave(
          req.body.reviewCycle.frequency,
          req.body.reviewCycle.cycleStartDate
        );
      } catch (cycleError) {
        console.error("Failed to auto-generate review cycles:", cycleError);
        // Don't fail the settings update if cycle generation fails
      }
    }

    res.status(200).json({
      message: "General settings updated successfully",
      settings: settingsDoc.general,
    });
  } catch (e) {
    Logger.printError(e, req);
    res
      .status(400)
      .json({ message: "Error updating General settings", error: e.message });
  }
};

// Objective Settings
const getObjectiveSettings = async (req, res) => {
  try {
    const settingsDoc = await PerformanceManagementSetting.findOne({});
    const {
      ObjectiveCategory,
    } = require("../../model/PerformanceManagement/ObjectiveCategory");
    const categories = await ObjectiveCategory.find({}, "name _id");

    const settings = settingsDoc
      ? settingsDoc.objectives
      : new PerformanceManagementSetting().objectives;

    // Sync available categories
    if (!settings.categoryLinking) {
      settings.categoryLinking = {};
    }
    settings.categoryLinking.availableCategories = categories.map(
      (cat) => cat.name
    );

    res.status(200).json({
      message: "Objective settings fetched successfully",
      settings,
      totalCategories: categories.length,
    });
  } catch (e) {
    Logger.printError(e, req);
    res
      .status(400)
      .json({ message: "Error fetching Objective settings", error: e.message });
  }
};

const updateObjectiveSettings = async (req, res) => {
  try {
    // Validate category linking settings
    if (req.body.categoryLinking) {
      const {
        ObjectiveCategory,
      } = require("../../model/PerformanceManagement/ObjectiveCategory");
      const totalCategories = await ObjectiveCategory.countDocuments();
      const { selectionMode, maxCategories } = req.body.categoryLinking;

      // Validate maxCategories doesn't exceed total available categories
      if (maxCategories && maxCategories > totalCategories) {
        return res.status(400).json({
          message: `Max categories (${maxCategories}) cannot exceed total available categories (${totalCategories})`,
          error: "INVALID_MAX_CATEGORIES",
        });
      }

      // If single mode, maxCategories should be 1
      if (selectionMode === "Single" && maxCategories && maxCategories !== 1) {
        return res.status(400).json({
          message: "Max categories must be 1 when selection mode is 'Single'",
          error: "INVALID_SELECTION_MODE",
        });
      }
    }

    // Update settings
    let settingsDoc = await PerformanceManagementSetting.findOne({});

    if (!settingsDoc) {
      settingsDoc = new PerformanceManagementSetting();
      settingsDoc.objectives = req.body;
      await settingsDoc.save();
    } else {
      Object.assign(settingsDoc.objectives, req.body);
      await settingsDoc.save();
    }

    res.status(200).json({
      message: "Objective settings updated successfully",
      settings: settingsDoc.objectives,
    });
  } catch (e) {
    Logger.printError(e, req);
    res
      .status(400)
      .json({ message: "Error updating Objective settings", error: e.message });
  }
};

// Competency Settings
const getCompetencySettings = (req, res) =>
  getSettingSection("competencies", req, res, "Competency");
const updateCompetencySettings = (req, res) =>
  updateSettingSection("competencies", req, res, "Competency");

// Review Settings
const getReviewSettings = (req, res) =>
  getSettingSection("reviews", req, res, "Review");
const updateReviewSettings = (req, res) =>
  updateSettingSection("reviews", req, res, "Review");

// Metric Settings
const getMetricSettings = (req, res) =>
  getSettingSection("metrics", req, res, "Metric");
const updateMetricSettings = (req, res) =>
  updateSettingSection("metrics", req, res, "Metric");

// AI Settings
const getAISettings = (req, res) => getSettingSection("ai", req, res, "AI");
const updateAISettings = (req, res) =>
  updateSettingSection("ai", req, res, "AI");

module.exports = {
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
};
