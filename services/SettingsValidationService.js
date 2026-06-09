const { PerformanceManagementSetting } = require("../model/PerformanceManagement/Settings/PerformanceManagementSetting");
const { matchRoleProfile } = require("../Utils/PerformanceMapping.utils");
const Logger = require("../../logger")("SettingsValidationService.js");

/**
 * Service for validating and managing performance management settings
 */
class SettingsValidationService {
  /**
   * Get and validate performance management settings
   * @returns {Promise<Object>} Validated settings object
   */
  static async getValidatedSettings() {
    try {
      const settings = await PerformanceManagementSetting.findOne({});

      if (!settings) {
        throw new Error("Performance management settings not found. Please configure settings in the Performance Management module.");
      }

      // Validate and extract required settings
      const validatedSettings = {
        // General settings
        general: {
          ratingScale: this.validateRatingScale(settings.general?.ratingScale),
          reviewCycle: settings.general?.reviewCycle || { frequency: "Quarterly" },
          weightage: this.validateWeightage(settings.general?.weightage)
        },

        // Competency settings
        competencies: {
          gapDetection: {
            enabled: settings.competencies?.gapDetection?.enabled || false,
            displayMethods: settings.competencies?.gapDetection?.displayMethods || []
          },
          thresholds: {
            minThresholdPercentage: this.validateThreshold(settings.competencies?.thresholds?.minThresholdPercentage)
          },
          roleProfiles: this.validateRoleProfiles(settings.competencies?.roleProfiles || []),
          trainingIntegration: settings.competencies?.trainingIntegration || {
            modules: [],
            assignmentMethod: "Manager assigns training"
          }
        },

        // Review settings
        reviews: {
          reviewType: settings.reviews?.reviewType || "traditional",
          workflow: {
            requireSelfReview: settings.reviews?.workflow?.requireSelfReview !== false,
            requireManagerReview: settings.reviews?.workflow?.requireManagerReview !== false,
            requirePeerReview: settings.reviews?.workflow?.requirePeerReview || false,
            requireHrReview: settings.reviews?.workflow?.requireHrReview || false
          },
          defaultTimeline: settings.reviews?.defaultTimeline || {
            selfReviewDuration: 7,
            managerReviewDuration: 7,
            peerReviewDuration: 7,
            acknowledgmentDuration: 3
          }
        }
      };

      return validatedSettings;
    } catch (error) {
      Logger.printError(error, null);
      throw new Error(`Settings validation failed: ${error.message}`);
    }
  }

  /**
   * Validate rating scale configuration
   * @param {Object} ratingScale - Rating scale object from settings
   * @returns {Object} Validated rating scale
   */
  static validateRatingScale(ratingScale) {
    if (!ratingScale) {
      Logger.printWarn("Rating scale not configured");
      throw new Error("Rating scale must be configured in Performance Management settings");
    }

    // Extract max rating from scale type
    const scaleType = ratingScale.type;
    const maxRatingMatch = scaleType.match(/\d+/g);
    const maxRating = maxRatingMatch ? parseInt(maxRatingMatch[maxRatingMatch.length - 1]) : 5;

    // Use user-provided labels if available, otherwise create basic labels
    let labels;
    if (ratingScale.labels && Array.isArray(ratingScale.labels) && ratingScale.labels.length > 0) {
      // Validate user-provided labels
      labels = ratingScale.labels.filter(label =>
        label && typeof label.value === 'number' &&
        label.value >= 1 && label.value <= maxRating &&
        typeof label.label === 'string' && label.label.trim() !== ''
      );

      if (labels.length === 0) {
        Logger.printWarn("No valid rating labels found in user configuration");
        throw new Error("Valid rating labels must be provided in Performance Management settings");
      }
    } else {
      Logger.printWarn("No rating labels configured in settings");
      throw new Error("Rating labels must be configured in Performance Management settings");
    }

    return {
      type: scaleType,
      maxRating,
      labels
    };
  }

  /**
   * Validate weightage configuration
   * @param {Object} weightage - Weightage object from settings
   * @returns {Object} Validated weightage
   */
  static validateWeightage(weightage) {
    if (!weightage) {
      Logger.printWarn("Weightage not configured");
      throw new Error("Weightage must be configured in Performance Management settings");
    }

    const objectives = weightage.objectives || 0;
    const competencies = weightage.competencies || 0;
    const reviews = weightage.reviews || 0;
    const total = objectives + competencies + reviews;

    // If total is 0, it means weights haven't been configured yet.
    // We only throw if the user tried to configure them but they don't add up to 100.
    if (total !== 100 && total !== 0) {
      Logger.printWarn(`Weightage totals ${total}%, should be 100%`);
      throw new Error(`Weightage must total 100%. Current total: ${total}%`);
    }

    // Default fallback if nothing is configured yet (prevent division by zero elsewhere)
    if (total === 0) {
      return { objectives: 40, competencies: 30, reviews: 30 };
    }

    return {
      objectives,
      competencies,
      reviews
    };
  }

  /**
   * Validate threshold percentage
   * @param {Number} threshold - Threshold percentage
   * @returns {Number} Validated threshold
   */
  static validateThreshold(threshold) {
    if (typeof threshold !== 'number' || threshold < 0 || threshold > 100) {
      Logger.printWarn(`Invalid threshold ${threshold}`);
      throw new Error("Competency threshold percentage must be between 0 and 100 in Performance Management settings");
    }
    return threshold;
  }

  /**
   * Validate role profiles
   * @param {Array} roleProfiles - Array of role profiles
   * @returns {Array} Validated role profiles
   */
  /**
   * Validate role profile (single)
   * @param {Object} roleProfile - Single role profile object
   * @returns {Object} Validated role profile
   */
  /**
   * Validate role profiles (multiple with category targets)
   * @param {Array} roleProfiles - Array of role profiles
   * @returns {Array} Validated role profiles
   */
  static validateRoleProfiles(roleProfiles) {
    if (!Array.isArray(roleProfiles)) {
      Logger.printInfo("No role profiles configured");
      return []; // Return empty array if no profiles
    }

    const validProfiles = roleProfiles.filter(profile =>
      profile.roleId &&
      profile.role &&
      profile.categoryTargets &&
      Array.isArray(profile.categoryTargets) &&
      profile.categoryTargets.length > 0
    );

    const validatedProfiles = validProfiles.map(profile => ({
      roleId: profile.roleId,
      role: profile.role,
      scale: profile.scale || "1-5 Scale",
      categoryTargets: profile.categoryTargets.filter(target =>
        target.categoryName &&
        typeof target.targetLevel === 'number' &&
        target.targetLevel >= 1 &&
        target.targetLevel <= 10
      )
    }));

    return validatedProfiles.filter(profile => profile.categoryTargets.length > 0);
  }

  /**
   * Get rating scale for a specific role
   * @param {String} roleId - Role ID
   * @returns {Promise<Object>} Role-specific rating scale
   */
  static async getRoleRatingScale(roleId) {
    try {
      const settings = await this.getValidatedSettings();

      // Robust role matching using utility
      const DesignationModel = require("../model/Designation/Designation");
      const actualDesignation = await DesignationModel.findById(roleId);

      const roleProfiles = settings.competencies.roleProfiles || [];
      const roleProfile = matchRoleProfile(roleProfiles, {
        designationId: roleId,
        designationTitle: actualDesignation?.title
      });

      if (roleProfile && roleProfile.scale) {
        return this.validateRatingScale({ type: roleProfile.scale });
      }

      // Return general scale if no role-specific scale
      return settings.general.ratingScale;
    } catch (error) {
      Logger.printError(error, null);
      throw error;
    }
  }
}

module.exports = SettingsValidationService;
