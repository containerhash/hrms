const { Competencies, CompetencieCategory } = require("../model/competencies/index.js");
const { convertToObjectId } = require("../Utils");
const SettingsValidationService = require("./SettingsValidationService");
const QuestionBank = require("../model/PerformanceManagement/QuestionBank");
const { matchRoleProfile } = require("../Utils/PerformanceMapping.utils");
const Logger = require("../../logger")("CompetencyStatusService.js");

/**
 * Service for managing competency status calculations and updates
 */
class CompetencyStatusService {
  /**
   * Calculate competency status from performance review data
   * @param {String} employeeId - Employee ID
   * @param {Array} feedbackResponses - Feedback responses from review
   * @param {String} designationId - Employee's designation ID
   * @param {Number} designationLevel - Employee's designation level
   * @param {String} designationName - Optional designation title for robust matching
   * @returns {Promise<Array>} Array of competency status objects
   */
  static async calculateCompetencyStatus(employeeId, feedbackResponses, designationId, designationLevel, designationName = null) {
    try {
      // Get validated performance settings
      const settings = await SettingsValidationService.getValidatedSettings();

      // Extract validated rating scale configuration
      const ratingScale = settings.general.ratingScale;
      const maxRating = ratingScale.maxRating;
      const ratingLabels = ratingScale.labels;

      // Extract validated competency settings
      const competencySettings = settings.competencies || {};
      const minThresholdPercentage = competencySettings.thresholds?.minThresholdPercentage || 100;
      const gapDetectionEnabled = competencySettings.gapDetection?.enabled || false;

      // Get role-specific profile for target levels with enhanced matching
      const roleProfiles = competencySettings?.roleProfiles || [];

      // Robust role matching using utility
      let designationTitle = designationName;
      
      if (!designationTitle && designationId) {
        const DesignationModel = require("../model/Designation/Designation");
        const actualDesignation = await DesignationModel.findById(designationId);
        designationTitle = actualDesignation?.title;
      }


      const roleProfile = matchRoleProfile(roleProfiles, {
        designationId: designationId?.toString(),
        designationLevel,
        designationTitle
      });

      if (!roleProfile) {
        Logger.printWarn(`No role profile found for designation: ${designationTitle} (ID: ${designationId}, Level: ${designationLevel}). Targets will be missing.`);
      }

      // Get core category IDs to be safe (matching individual view logic)
      const coreCategories = await CompetencieCategory.find({
        title: { $regex: /core/i },
      }).select("_id");
      const coreCategoryIds = coreCategories.map((c) => c._id);

      // Get competencies for this employee - synced with individual view query
      const comps = await Competencies.find({
        $or: [
          {
            designation: {
              $elemMatch: {
                designationId: convertToObjectId(designationId),
                $or: [
                  { level: designationLevel && !isNaN(parseInt(designationLevel)) ? parseInt(designationLevel) : null },
                  { level: null },
                  { level: { $exists: false } }
                ]
              }
            }
          },
          { isCore: true },
          { category: { $in: coreCategoryIds } },
        ],
        isDraft: { $ne: true }
      }).populate("category", "title");

      // Get all question IDs from feedback
      const allQuestionIds = new Set();
      if (feedbackResponses && Array.isArray(feedbackResponses)) {
        feedbackResponses.forEach(resp => {
          if (resp.questionId) allQuestionIds.add(resp.questionId.toString());
        });
      }

      // Get questions for competency mapping
      const questions = await QuestionBank.find({ _id: { $in: Array.from(allQuestionIds) } });
      const questionMap = new Map(questions.map(q => [q._id.toString(), q]));

      // Calculate status for each competency
      const processedComps = comps.map(comp => {
        const compId = comp._id.toString();
        let latestAvg = null;

        // Calculate average rating from feedback responses
        const ratings = [];
        if (feedbackResponses && Array.isArray(feedbackResponses)) {
          feedbackResponses.forEach(resp => {
            const q = questionMap.get(resp.questionId?.toString());
            if (q && q.competencies?.some(id => id.toString() === compId)) {
              if (typeof resp.response === 'number') {
                // Ensure rating is within configured scale
                const normalizedRating = Math.min(Math.max(resp.response, 1), maxRating);
                ratings.push(normalizedRating);
              }
            }
          });
        }

        if (ratings.length > 0) {
          latestAvg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
        }

        // Determine status based on validated settings with category-specific targets
        let status = "Not Started";
        let targetLevel = null;

        // Get category-specific target level from role profile
        if (roleProfile && roleProfile.categoryTargets && comp.category) {
          const categoryTarget = roleProfile.categoryTargets.find(
            ct => (ct.categoryId?._id || ct.categoryId)?.toString() === comp.category?._id?.toString() || 
                  ct.categoryName === comp.category.title
          );
          targetLevel = categoryTarget?.targetLevel;
        }

        // Fallback to role-level target if no category-specific target found
        if (!targetLevel && roleProfile?.targetLevel) {
          targetLevel = roleProfile.targetLevel;
        }

        // Use role-specific scale if available, otherwise use general scale
        const roleScale = roleProfile?.scale || ratingScale.type;
        const roleMaxRatingMatch = roleScale.match(/\d+/g);
        const roleMaxRating = roleMaxRatingMatch ? parseInt(roleMaxRatingMatch[roleMaxRatingMatch.length - 1]) : maxRating;

        if (latestAvg !== null && gapDetectionEnabled) {
          if (targetLevel) {
            // Enhanced threshold calculation
            let thresholdVal = 0;
            if (minThresholdPercentage && minThresholdPercentage > 0) {
              thresholdVal = (minThresholdPercentage / 100) * targetLevel;
            } else {
              // Default to 100% of target if no threshold set
              thresholdVal = targetLevel;
            }

            // Determine status with role-specific scale
            if (latestAvg >= thresholdVal) {
              status = latestAvg > targetLevel ? "Exceeds" : "Met";
            } else {
              status = "Gap";
            }
          } else {
            // Default to Met if no target level is set but rating exists - Log this as it might hide gaps
            Logger.printWarn(`No target level found for competency "${comp.title}" (ID: ${compId}) for employee ${employeeId}. Status defaulting to Met.`);
            status = "Met";
          }
        } else if (latestAvg !== null) {
          // Gap detection disabled, but rating exists
          status = "Met";
        }

        return {
          id: compId,
          title: comp.title,
          status,
          category: comp.category?.title,
          isCore: comp.isCore || (comp.category?.title || "").toLowerCase().includes("core"),
          level: latestAvg,
          maxRating: roleMaxRating,
          targetLevel: targetLevel,
          calculatedAt: new Date(),
          source: 'performance_review',
          thresholdUsed: minThresholdPercentage,
          scaleUsed: roleScale,
          ratingLabels: ratingLabels,
          calculationDetails: {
            averageRating: latestAvg ? latestAvg.toFixed(2) : null,
            targetLevel: targetLevel,
            thresholdPercentage: minThresholdPercentage,
            calculatedThreshold: targetLevel && minThresholdPercentage ? ((minThresholdPercentage / 100) * targetLevel).toFixed(2) : targetLevel,
            gapDetectionEnabled: gapDetectionEnabled,
            roleProfile: roleProfile ? {
              roleId: roleProfile.roleId,
              role: roleProfile.role,
              categoryTargets: roleProfile.categoryTargets,
              scale: roleProfile.scale,
              hasCategorySpecificTargets: roleProfile.categoryTargets && roleProfile.categoryTargets.length > 0
            } : null,
            categoryTargetUsed: roleProfile && roleProfile.categoryTargets && comp.category ? roleProfile.categoryTargets.find(
              ct => (ct.categoryId?._id || ct.categoryId)?.toString() === comp.category?._id?.toString() || 
                    ct.categoryName === comp.category.title
            ) : null
          }
        };
      });

      return processedComps;
    } catch (error) {
      Logger.printError(error, null);
      throw new Error(`Failed to calculate competency status: ${error.message}`);
    }
  }

  /**
   * Update competency status in database
   * @param {String} employeeId - Employee ID
   * @param {Array} competencyStatuses - Array of competency status objects
   * @returns {Promise} Update result
   */
  static async updateCompetencyStatus(employeeId, competencyStatuses) {
    try {
      const updatePromises = competencyStatuses.map(async (compStatus) => {
        // Update competency record with status history
        await Competencies.findByIdAndUpdate(
          compStatus.id,
          {
            $push: {
              statusHistory: {
                status: compStatus.status,
                calculatedAt: compStatus.calculatedAt,
                source: compStatus.source,
                level: compStatus.level,
                maxRating: compStatus.maxRating,
                targetLevel: compStatus.targetLevel
              }
            }
          }
        );
      });

      await Promise.all(updatePromises);

      Logger.printInfo(`Updated competency status for employee ${employeeId}`, {
        competenciesUpdated: competencyStatuses.length
      });

      return {
        success: true,
        message: `Updated ${competencyStatuses.length} competencies`,
        updatedCount: competencyStatuses.length
      };
    } catch (error) {
      Logger.printError(error, null);
      throw new Error(`Failed to update competency status: ${error.message}`);
    }
  }

  /**
   * Get competency status history for an employee
   * @param {String} employeeId - Employee ID
   * @param {Object} options - Query options
   * @returns {Promise<Array>} Status history
   */
  static async getCompetencyStatusHistory(employeeId, options = {}) {
    try {
      const { limit = 10, skip = 0 } = options;

      const competencies = await Competencies.find({
        'statusHistory.0': { $exists: true }
      })
        .select('title statusHistory')
        .limit(parseInt(limit))
        .skip(parseInt(skip))
        .sort({ 'statusHistory.calculatedAt': -1 });

      return competencies;
    } catch (error) {
      Logger.printError(error, null);
      throw new Error(`Failed to get competency status history: ${error.message}`);
    }
  }

  /**
   * Get competency trends over time
   * @param {String} employeeId - Employee ID
   * @param {Number} months - Number of months to analyze
   * @returns {Promise<Object>} Trend data
   */
  static async getCompetencyTrends(employeeId, months = 12) {
    try {
      const startDate = new Date();
      startDate.setMonth(startDate.getMonth() - months);

      const competencies = await Competencies.find({
        'statusHistory': {
          $elemMatch: {
            calculatedAt: { $gte: startDate }
          }
        }
      })
        .select('title statusHistory')
        .lean();

      const trends = {};
      competencies.forEach(comp => {
        const history = comp.statusHistory
          .filter(h => h.calculatedAt >= startDate)
          .sort((a, b) => a.calculatedAt - b.calculatedAt);

        trends[comp.title] = history.map(h => ({
          date: h.calculatedAt,
          status: h.status,
          level: h.level
        }));
      });

      return trends;
    } catch (error) {
      Logger.printError(error, null);
      throw new Error(`Failed to get competency trends: ${error.message}`);
    }
  }
}

module.exports = CompetencyStatusService;
