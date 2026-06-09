const { Competencies, CompetencieCategory } = require("../../model/competencies");
const { PerformanceReview } = require("../../model/PerformanceManagement/PerformanceReview");
const { PerformanceManagementSetting } = require("../../model/PerformanceManagement/Settings/PerformanceManagementSetting");
const QuestionBank = require("../../model/PerformanceManagement/QuestionBank");
const { DevelopmentPlan } = require("../../model/developmentPlan/developmentPlan");
const { convertToObjectId } = require("../../Utils");
const { matchRoleProfile } = require("../../Utils/PerformanceMapping.utils");
const Logger = require("./../../../logger")("competencies/index.js");

// Utility to parse designation input (can be "id", "id_level", or object)
const parseDesignations = (designationInput) => {
  const inputs = Array.isArray(designationInput) ? designationInput : [designationInput];
  const results = [];
  const seen = new Set();

  inputs.forEach((input) => {
    let id = null;
    let level = null;

    if (typeof input === "string") {
      if (input.includes("_")) {
        const [baseId, lvlStr] = input.split("_");
        id = baseId;
        level = parseInt(lvlStr) || null;
      } else {
        id = input;
      }
    } else if (typeof input === "object" && input !== null) {
      if (input.designationId) {
        id = (input.designationId._id || input.designationId).toString();
        level = input.level !== undefined ? input.level : null;
      } else if (input._id && !input.hasOwnProperty('level')) {
        id = input._id.toString();
        level = null;
      } else if (input.id && !input.hasOwnProperty('level')) {
        id = input.id.toString();
        level = null;
      }
    }

    if (id && id.length === 24 && /^[0-9a-fA-F]+$/.test(id)) {
      const key = `${id}_${level}`;
      if (!seen.has(key)) {
        results.push({ designationId: id, level });
        seen.add(key);
      }
    }
  });

  return results;
};

const getCompetencies = async (req, res) => {
  try {
    const data = await Competencies.find({})
      .populate("designation.designationId", ["title"])
      .populate("category", ["title"])
      .populate("position", ["title"]);
    res.status(200).json({ data });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};

const createCompetencies = async (req, res) => {
  try {
    const { category, title } = req.body;

    // Check for duplicate title in the same category
    const existing = await Competencies.findOne({
      title: { $regex: new RegExp(`^${title}$`, 'i') },
      category: convertToObjectId(category)
    });

    if (existing) {
      return res.status(400).json({ message: "A competency with this title already exists in this category" });
    }

    let isCore = false;
    if (category) {
      const cat = await CompetencieCategory.findById(category);
      if (cat && cat.title.toLowerCase().includes("core")) {
        isCore = true;
      }
    }

    const data = await Competencies.create({ ...req.body, isCore });
    res
      .status(200)
      .json({ data, message: "Competencies Created Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};

const updateCompetencies = async (req, res) => {
  const id = req.params.id;

  try {
    const { category, designation } = req.body;
    const updateData = { ...req.body };

    if (category) {
      const cat = await CompetencieCategory.findById(category);
      if (cat) {
        updateData.isCore = cat.title.toLowerCase().includes("core");
      }
    }

    if (designation) {
      updateData.designation = parseDesignations(designation);
    }

    // Ensure we don't save the legacy designationLevel field
    delete updateData.designationLevel;

    const data = await Competencies.findByIdAndUpdate(id, updateData, {
      new: true,
    })
      .populate("designation.designationId", ["title"])
      .populate("category", ["title"]);

    res
      .status(200)
      .json({ data, message: "Competencies Updated Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: error.message || error });
  }
};

const deleteCompetencies = async (req, res) => {
  const id = req.params.id;
  try {
    const data = await Competencies.findByIdAndDelete(id);

    // Cleanup: Remove this competency from all User Development Plans
    if (data) {
      await DevelopmentPlan.deleteMany({ competencie: id });
    }

    res
      .status(200)
      .json({ data, message: "Competencies Deleted Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};

const getCompetenciesByDepartmentsId = async (req, res) => {
  try {
    const { id } = req.params;

    // Get core category IDs
    const coreCategories = await CompetencieCategory.find({
      title: { $regex: /core/i },
    }).select("_id");
    const coreCategoryIds = coreCategories.map((c) => c._id);

    const data = await Competencies.find({
      $or: [
        { "designation.designationId": convertToObjectId(id) },
        { isCore: true },
        { category: { $in: coreCategoryIds } },
      ],
    })
      .populate("designation", ["title"])
      .populate("category", ["title"])
      .populate("position", ["title"]);

    if (!data || data.length === 0) {
      return res.status(404).json({ message: "Not Found" });
    }

    res.status(200).json({ data, message: "Competencies Data by Department" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: error.message || "Internal Server Error" });
  }
};

const getCompetenciesByDesignation = async (req, res) => {
  try {
    const { designationId } = req.params;
    const { employeeId, designationLevel } = req.query;

    // Get core category IDs to be safe
    const coreCategories = await CompetencieCategory.find({
      title: { $regex: /core/i },
    }).select("_id");
    const coreCategoryIds = coreCategories.map((c) => c._id);

    // Validate designationLevel before using in query
    const levelFilter = [];
    if (designationLevel !== undefined && designationLevel !== null && designationLevel !== '') {
      const parsedLevel = parseInt(designationLevel);
      if (!isNaN(parsedLevel)) {
        levelFilter.push({ "designation.level": parsedLevel });
      }
    }
    levelFilter.push({ "designation.level": null });
    levelFilter.push({ "designation.level": { $exists: false } });

    const competencies = await Competencies.find({
      $or: [
        {
          "designation.designationId": convertToObjectId(designationId),
          $or: levelFilter
        },
        { isCore: true },
        { category: { $in: coreCategoryIds } },
      ],
      isDraft: { $ne: true },
    })
      .populate("designation.designationId", ["title"])
      .populate("category", ["title"])
      .populate("position", ["title"]);

    let data = competencies.map((c) => c.toObject());

    if (employeeId) {
      // 1. Fetch All Completed Reviews for History & Comments
      const allReviews = await PerformanceReview.find({
        employee: convertToObjectId(employeeId),
        status: {
          $in: ["completed", "closed", "awaiting_acknowledgment", "disputed"],
        },
      })
        .sort({ updatedAt: 1 })
        .populate("primaryReviewer", "userName")
        .populate("reviewers.reviewer", "userName");

      // 2. Fetch Settings for Thresholds, Target Levels, and Rating Scale
      const settings = await PerformanceManagementSetting.findOne({});

      // Determine Max Rating from Global Settings
      const ratingScaleType = settings?.general?.ratingScale?.type || "1-5 Scale";
      const maxRatingMatch = ratingScaleType.match(/\d+/g);
      const maxRating = maxRatingMatch ? parseInt(maxRatingMatch[maxRatingMatch.length - 1]) : 5;

      const competencySettings = settings?.competencies || {};
      const minThreshold =
        competencySettings.thresholds?.minThresholdPercentage || 100;

      const roleProfiles = competencySettings?.roleProfiles || [];

      // Enhanced role matching using robust utility
      const DesignationModel = require("../../model/Designation/Designation");
      const actualDesignation = await DesignationModel.findById(designationId);

      const roleProfile = matchRoleProfile(roleProfiles, {
        designationId,
        designationLevel,
        designationTitle: actualDesignation?.title
      });


      // Helper to determine target level for a specific competency
      const getTargetLevel = (comp) => {
        const categoryId = comp.category?._id?.toString() || comp.category?.toString();

        // 1. Try to find category-specific target
        let target = roleProfile?.categoryTargets?.find(
          (ct) => (ct.categoryId?._id || ct.categoryId)?.toString() === categoryId
        )?.targetLevel;

        // 2. Fallback to role-level target
        if (target === undefined || target === null) {
          target = roleProfile?.targetLevel;
        }

        return target;
      };

      if (allReviews.length > 0) {
        // Collect all question IDs for mapping
        const allQuestionIds = new Set();
        allReviews.forEach((review) => {
          if (review.feedbackResponses && Array.isArray(review.feedbackResponses)) {
            review.feedbackResponses.forEach((resp) => {
              if (resp.questionId) allQuestionIds.add(resp.questionId.toString());
            });
          }
        });

        const questions = await QuestionBank.find({
          _id: { $in: Array.from(allQuestionIds) },
        });
        const questionMap = new Map(questions.map((q) => [q._id.toString(), q]));

        // Process competencies one by one
        data = data.map((comp) => {
          const compId = comp._id.toString();
          const target = getTargetLevel(comp);

          // If no target is set in settings, we cannot calculate Met/Gap status reliably
          if (target === undefined || target === null) {
            return {
              ...comp,
              status: "Not Configured",
              currentLevel: "-",
              targetLevel: "Not Configured",
              maxRating: maxRating,
              lastAssessed: "N/A",
              historicalData: [],
              comments: [],
            };
          }

          // Enhanced threshold calculation
          let thresholdValue = 0;
          if (target && minThreshold) {
            thresholdValue = (minThreshold / 100) * target;
          } else if (target) {
            // Default to 100% of target if no threshold set
            thresholdValue = target;
          }

          const historicalData = [];
          const comments = [];
          let latestAvgRating = null;
          let latestReviewDate = "Never";
          const allRatingsForCompetency = [];

          // Scan all reviews sequentially to build history
          allReviews.forEach((review) => {
            const ratingsInReview = [];
            const reviewYear = new Date(review.updatedAt).getFullYear().toString();
            const reviewDateLabel = new Date(review.updatedAt).toLocaleDateString("en-GB");

            if (review.feedbackResponses && Array.isArray(review.feedbackResponses)) {
              review.feedbackResponses.forEach((resp) => {
                const q = questionMap.get(resp.questionId?.toString());
                if (q && q.competencies && q.competencies.some((id) => id.toString() === compId)) {
                  // If numeric response, add to ratings
                  if (typeof resp.response === "number") {
                    ratingsInReview.push(resp.response);
                    allRatingsForCompetency.push(resp.response);
                  }
                  // If text response, add to comments
                  else if (typeof resp.response === "string" && resp.response.length > 5) {
                    const reviewerName = review.reviewers.find(
                      (r) => (r.reviewer?._id || r.reviewer)?.toString() === resp.submittedBy?.toString()
                    )?.reviewer?.userName || "Anonymous";

                    comments.push({
                      reviewer: reviewerName,
                      date: reviewDateLabel,
                      text: resp.response,
                    });
                  }
                }
              });
            }

            if (ratingsInReview.length > 0) {
              const avg = ratingsInReview.reduce((a, b) => a + b, 0) / ratingsInReview.length;
              latestAvgRating = avg;
              latestReviewDate = reviewDateLabel;

              // Add to historical data (group by year or just add as entry)
              historicalData.push({
                year: reviewYear,
                level: parseFloat(avg.toFixed(1)),
                date: reviewDateLabel
              });
            }
          });

          if (latestAvgRating !== null) {
            // Enhanced status calculation
            let status = "Not Started";

            if (target && thresholdValue > 0) {
              if (latestAvgRating >= thresholdValue) {
                status = latestAvgRating > target ? "Exceeds" : "Met";
              } else {
                status = "Gap";
              }
            } else if (target) {
              // If target exists but no threshold, use target as threshold
              status = latestAvgRating >= target ? "Met" : "Gap";
            } else {
              // No target configured - default to Met if rating exists
              status = "Met";
            }

            return {
              ...comp,
              status: status,
              currentLevel: `${latestAvgRating.toFixed(1)}/${maxRating}`,
              targetLevel: `${target}/${maxRating}`,
              maxRating: maxRating,
              lastAssessed: latestReviewDate,
              historicalData: historicalData,
              comments: comments.slice(-5), // Only last 5 comments
              thresholdUsed: thresholdValue,
              calculationDetails: {
                averageRating: latestAvgRating.toFixed(2),
                targetLevel: target,
                thresholdPercentage: minThreshold,
                calculatedThreshold: thresholdValue,
                maxRating: maxRating,
                debugInfo: {
                  originalTarget: target,
                  originalThreshold: thresholdValue,
                  finalStatus: status
                }
              }
            };
          }

          return {
            ...comp,
            status: "Not Started",
            currentLevel: "-",
            targetLevel: `${target}/${maxRating}`,
            maxRating: maxRating,
            lastAssessed: "Never",
            historicalData: [],
            comments: [],
          };
        });
      } else {
        // No reviews found
        data = data.map((comp) => {
          const target = getTargetLevel(comp);
          const compTargetDisplay = target ? `${target}/${maxRating}` : "Not Configured";

          return {
            ...comp,
            status: "Not Started",
            currentLevel: "-",
            targetLevel: compTargetDisplay,
            maxRating: maxRating,
            lastAssessed: "Never",
            historicalData: [],
            comments: [],
          };
        });
      }
    } else {
      // No employee ID - Use global settings for defaults exclusively
      const settings = await PerformanceManagementSetting.findOne({});
      const ratingScaleType = settings?.general?.ratingScale?.type || "1-5 Scale";
      const maxRatingMatch = ratingScaleType.match(/\d+/g);
      const maxRating = maxRatingMatch ? parseInt(maxRatingMatch[maxRatingMatch.length - 1]) : 5;

      data = data.map((comp) => ({
        ...comp,
        status: "N/A",
        currentLevel: "-",
        targetLevel: "N/A",
        maxRating: maxRating,
        lastAssessed: "-",
        historicalData: [],
        comments: [],
      }));
    }

    res.status(200).json({ data, message: "Competencies Data by Designation" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: error.message || "Internal Server Error" });
  }
};

const assignCompetency = async (req, res) => {
  try {
    const { competencyId, designation } = req.body;
    const competency = await Competencies.findById(competencyId).populate(
      "category"
    );
    if (!competency) {
      return res.status(404).json({ message: "Competency not found" });
    }

    const isCore = competency.category?.title?.toLowerCase().includes("core");

    // Existing assignments
    const currentAssignments = parseDesignations(competency.designation);
    const incomingAssignments = parseDesignations(designation);

    // Merge logic: Combine existing and new, ensuring unique pairs
    const mergedMap = new Map();
    [...currentAssignments, ...incomingAssignments].forEach(item => {
      mergedMap.set(`${item.designationId}_${item.level}`, item);
    });

    const finalDesignations = Array.from(mergedMap.values());

    const updatedCompetency = await Competencies.findByIdAndUpdate(
      competencyId,
      {
        $set: {
          designation: finalDesignations,
        },
        $unset: { designationLevel: "" },
        isCore: isCore,
      },
      { new: true }
    )
      .populate("designation.designationId", ["title"])
      .populate("category", ["title"]);

    res.status(200).json({
      data: updatedCompetency,
      message: "Competency Assigned Successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: error.message });
  }
};

const unassignCompetency = async (req, res) => {
  try {
    const { competencyId, designationIds } = req.body;

    if (!designationIds || designationIds.length === 0) {
      const updatedCompetency = await Competencies.findByIdAndUpdate(
        competencyId,
        { $set: { designation: [] } },
        { new: true }
      );
      return res.status(200).json({
        data: updatedCompetency,
        message: "Competency Unassigned Successfully",
      });
    }

    const competency = await Competencies.findById(competencyId);
    if (!competency) {
      return res.status(404).json({ message: "Competency not found" });
    }

    const normalizedIdsToUnassign = parseDesignations(designationIds);

    const currentDesignations = Array.isArray(competency.designation)
      ? competency.designation
      : [];

    const finalDesignations = currentDesignations.filter((d) => {
      const dId = (d.designationId?._id || d.designationId || d).toString();
      const dLevel = d.level || null;

      return !normalizedIdsToUnassign.some(
        (un) => un.designationId === dId && (un.level === null || un.level === dLevel)
      );
    });

    const updatedCompetency = await Competencies.findByIdAndUpdate(
      competencyId,
      { $set: { designation: finalDesignations } },
      { new: true }
    );

    res.status(200).json({
      data: updatedCompetency,
      message: "Competency Unassigned Successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: error.message });
  }
};

module.exports = {
  getCompetencies,
  createCompetencies,
  deleteCompetencies,
  updateCompetencies,
  getCompetenciesByDepartmentsId,
  getCompetenciesByDesignation,
  assignCompetency,
  unassignCompetency,
};
