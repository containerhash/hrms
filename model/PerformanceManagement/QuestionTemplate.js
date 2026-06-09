const mongoose = require("mongoose");
const { Schema } = mongoose;
const Logger = require("../../../logger")("QuestionTemplate.js");

/**
 * Performance Review Question Template Schema
 * 
 * Templates for organizing questions from the question bank
 * into structured review forms based on competencies.
 */
const QuestionTemplateSchema = new Schema({
    templateName: {
        type: String,
        required: true,
        trim: true
    },
    description: {
        type: String,
        trim: true
    },

    // Template configuration
    designation: {
        type: Schema.Types.ObjectId,
        ref: "Designation",
        required: true
    },

    // For multi-level designations, store the specific level
    designationLevel: {
        type: Number,
        default: null
    },
    bsYear: {
        type: Number,
        required: true
    },
    cycleOrder: {
        type: Number,
        required: true
    },
    targetAudience: {
        type: String,
        enum: ["self", "peer", "manager", "360_degree", "all"],
        default: "all"
    },

    // Question selection strategy
    questionSelection: {
        type: String,
        enum: ["manual", "automated", "hybrid"],
        default: "manual"
    },

    // Review type for this template
    reviewType: {
        type: String,
        enum: ["performance", "probation", "general", "traditional", "collaborative", "multi_rater", "full_circle"],
        default: "traditional"
    },

    // Questions in this template
    questions: [{
        questionBankId: {
            type: Schema.Types.ObjectId,
            ref: "QuestionBank",
            required: true
        },
        // Direct question data for performance (no populate needed)
        question: {
            type: String,
            required: true
        },
        questionType: {
            type: String,
            enum: ["rating", "text", "boolean", "number"],
            default: "rating"
        },
        competencyCategory: {
            type: Schema.Types.ObjectId,
            ref: "competencieCategory"
        },
        competencyName: {
            type: String,
            default: null
        },
        competencyCategoryTitle: {
            type: String,
            default: null
        },
        targetAudience: {
            type: String,
            enum: ["self", "peer", "manager", "360_degree", "all"],
            default: "all"
        },
        order: {
            type: Number,
            required: true
        },
        isRequired: {
            type: Boolean,
            default: false
        },
        weightage: {
            type: Number,
            min: 0,
            max: 100,
            default: 0
        }
    }],

    // Auto-selection configuration (for auto modes)
    autoSelectionConfig: {
        questionsPerCompetency: {
            type: Number,
            default: 1 // Default. Deprecated in favor of auto-partitioning but kept for schema compatibility
        },
        competencyCategories: [{
            categoryId: {
                type: Schema.Types.ObjectId,
                ref: "competencieCategory"
            },
            questionCount: {
                type: Number,
                default: 3
            }
        }],
        competencies: [{
            competencyId: {
                type: Schema.Types.ObjectId,
                ref: "competencie"
            },
            questionCount: {
                type: Number,
                default: 1
            }
        }],
        excludeRecentUsed: {
            type: Boolean,
            default: true
        }
    },

    // Status
    isActive: {
        type: Boolean,
        default: true
    },

    // Audit
    createdBy: {
        type: Schema.Types.ObjectId,
        ref: "userModel",
        required: true
    },
    updatedBy: {
        type: Schema.Types.ObjectId,
        ref: "userModel"
    }
}, {
    timestamps: true,
    collection: "question_templates"
});

// Indexes
QuestionTemplateSchema.index({ reviewType: 1, isActive: 1 });
QuestionTemplateSchema.index({ targetAudience: 1, isActive: 1 });

/**
 * Static method to generate template name using dynamic cycle info
 */
QuestionTemplateSchema.statics.generateTemplateName = async function (designationId, bsYear, cycleOrder, cycleName, designationLevel) {
    const Designation = mongoose.model("Designation");
    const designation = await Designation.findById(designationId);

    if (!designation) {
        throw new Error("Designation not found");
    }

    let templateName = `${designation.title} - ${cycleName} Review`;

    // Add level information for multi-level designations
    if (designationLevel && designation.type === 'multi') {
        templateName = `${designation.title} Level ${designationLevel} - ${cycleName} Review`;
    }

    return templateName;
};

/**
 * Static method: Generate questions for template
 * Used for auto-selection modes with intelligent assignment logic
 */
QuestionTemplateSchema.statics.generateQuestions = async function (templateConfig, cycleInfo) {
    const QuestionBank = mongoose.model("QuestionBank");
    const PerformanceManagementSetting = mongoose.model("PerformanceManagementSetting");
    const Competencies = mongoose.model("competencie");

    // Get review cycle settings to determine frequency
    const settings = await PerformanceManagementSetting.findOne({});
    const reviewFrequency = settings?.general?.reviewCycle?.frequency || "Quarterly";

    if (templateConfig.questionSelection === "automated" || templateConfig.questionSelection === "hybrid") {
        let selectedQuestions = [];
        const config = templateConfig.autoSelectionConfig || {};

        // Determine total cycles/segments for auto-partitioning based on review frequency
        // Logic: if Quarterly, divide questions into 4 parts. each cycle gets 1/4th.
        let totalCycles = 1;
        if (reviewFrequency === "Quarterly") totalCycles = 4;
        else if (reviewFrequency === "Biannual") totalCycles = 2;
        else if (reviewFrequency === "Annual") totalCycles = 1;
        else if (reviewFrequency === "Monthly") totalCycles = 12;

        // Handle special case: cycleOrder 0 means generate for entire year
        const isEntireYear = cycleInfo.cycleOrder === 0;
        const actualTotalCycles = isEntireYear ? (cycleInfo.totalCycles || totalCycles) : totalCycles;

        // 1. Auto-Fetch Competencies (Core + Designation Specific)
        // Find core competencies
        const coreCompetencies = await Competencies.find({ isCore: true, isDraft: { $ne: true } }).select('_id category');

        // Find designation-specific competencies
        let designationCompetencies = [];
        if (templateConfig.designation) {
            const query = {
                designation: {
                    $elemMatch: {
                        designationId: templateConfig.designation
                    }
                },
                isDraft: { $ne: true }
            };

            // If specific level is provided in cycleInfo, filter by it
            if (cycleInfo.designationLevel) {
                query.designation.$elemMatch.$or = [
                    { level: cycleInfo.designationLevel },
                    { level: null }
                ];
            }

            designationCompetencies = await Competencies.find(query).select('_id category');
        }

        const coreCompIds = coreCompetencies.map(c => c._id);
        const coreCatIds = coreCompetencies.map(c => c.category).filter(Boolean);
        const uniqueCoreSearchIds = [...new Set([...coreCompIds.map(id => id.toString()), ...coreCatIds.map(id => id.toString())])];

        const desCompIds = designationCompetencies.map(c => c._id);
        const desCatIds = designationCompetencies.map(c => c.category).filter(Boolean);
        const uniqueDesSearchIds = [...new Set([...desCompIds.map(id => id.toString()), ...desCatIds.map(id => id.toString())])];

        // Logger.printInfo(`Generating: ${coreCompetencies.length} Core, ${designationCompetencies.length} Des (Cycle: ${cycleInfo.cycleOrder}/${totalCycles})`);

        let pool = [];

        if (uniqueCoreSearchIds.length > 0) {
            const coreQuestions = await QuestionBank.selectQuestionsForReview(
                uniqueCoreSearchIds,
                { ...cycleInfo, cycleOrder: 0 },
                1,
                templateConfig.targetAudience,
                false
            );
            pool.push(...coreQuestions);
        }

        if (uniqueDesSearchIds.length > 0) {
            const desQuestions = await QuestionBank.selectQuestionsForReview(
                uniqueDesSearchIds,
                { ...cycleInfo, cycleOrder: 0 },
                1,
                templateConfig.targetAudience,
                false
            );
            pool.push(...desQuestions);
        }

        // Fetch review-type questions from QuestionBank
        const reviewQuery = {
            questionCategory: "review",
            isActive: true
        };

        // Apply same target audience filter
        let audiencesToSearch = ["all"];
        if (templateConfig.targetAudience) {
            if (templateConfig.targetAudience === "all") {
                audiencesToSearch.push("self", "manager", "peer", "360_degree", "direct_report");
            } else {
                audiencesToSearch.push(templateConfig.targetAudience);
                if (templateConfig.targetAudience === "direct_report" || templateConfig.targetAudience === "manager") {
                    audiencesToSearch.push("manager", "direct_report");
                }
                if (templateConfig.targetAudience === "self") {
                    audiencesToSearch.push("self");
                }
                if (templateConfig.targetAudience === "peer") {
                    audiencesToSearch.push("peer");
                }
            }
        }
        reviewQuery.targetAudience = { $in: [...new Set(audiencesToSearch.filter(Boolean))] };

        const reviewQuestions = await QuestionBank.find(reviewQuery);
        pool.push(...reviewQuestions);

        // Deduplicate in case a category or question overlaps
        const uniquePoolMap = new Map();
        pool.forEach(q => uniquePoolMap.set(q._id.toString(), q));
        pool = Array.from(uniquePoolMap.values());

        if (pool.length > 0) {
            // Map pool to template questions format with full denormalized names
            // Follow chain: Question → Competency → Category to resolve names
            const CompetencieCategory = mongoose.model("competencieCategory");

            const allComps = await Competencies.find({
                _id: { $in: pool.flatMap(q => q.competencies || []) }
            }).select('_id title category');

            // Build competency map: compId → { title, categoryId }
            const compMap = new Map(allComps.map(c => [c._id.toString(), { title: c.title, categoryId: c.category }]));

            // Fetch all relevant categories
            const categoryIds = [...new Set(allComps.map(c => c.category?.toString()).filter(Boolean))];
            const allCats = await CompetencieCategory.find({ _id: { $in: categoryIds } }).select('_id title');
            const catMap = new Map(allCats.map(c => [c._id.toString(), c.title]));

            selectedQuestions = pool.map((q, index) => {
                let realCategory = q.competencyCategory;
                let competencyName = null;
                let competencyCategoryTitle = null;

                // Resolve through competency chain
                if (q.competencies && q.competencies.length > 0) {
                    const firstCompId = q.competencies[0].toString();
                    const compData = compMap.get(firstCompId);
                    if (compData) {
                        competencyName = compData.title;
                        realCategory = compData.categoryId;
                        if (compData.categoryId) {
                            competencyCategoryTitle = catMap.get(compData.categoryId.toString()) || null;
                        }
                    }
                }

                // Fallback: if we still have a category ID but no title, try to resolve it
                if (!competencyCategoryTitle && realCategory) {
                    competencyCategoryTitle = catMap.get(realCategory.toString()) || null;
                }

                // Set category title to "Review" for review-type questions
                if (q.questionCategory === "review") {
                    competencyCategoryTitle = "Review";
                }

                return {
                    questionBankId: q._id,
                    question: q.question,
                    questionType: q.questionType,
                    competencyCategory: realCategory,
                    competencyName: competencyName,
                    competencyCategoryTitle: competencyCategoryTitle,
                    targetAudience: q.targetAudience,
                    order: index + 1,
                    isRequired: false,
                    weightage: q.weightage || 0
                };
            });
        }

        if (selectedQuestions.length > 0) {
            // IF this was a specific cycle request (cycleOrder > 0), we need to partition the year-pool balancedly
            if (cycleInfo.cycleOrder > 0 && isEntireYear === false) {
                const numCycles = actualTotalCycles;
                const cycleIdx = cycleInfo.cycleOrder - 1;

                // Separate review questions (to be added to every cycle) from competency questions (to be partitioned)
                const competencyQuestions = selectedQuestions.filter(q => q.competencyCategoryTitle !== 'Review');
                const reviewQuestions = selectedQuestions.filter(q => q.competencyCategoryTitle === 'Review');

                // Group by audience for balanced partitioning
                const audienceGroups = {};
                competencyQuestions.forEach(q => {
                    const aud = q.targetAudience || 'all';
                    if (!audienceGroups[aud]) audienceGroups[aud] = [];
                    audienceGroups[aud].push(q);
                });

                const cycleQuestions = [];
                Object.values(audienceGroups).forEach(group => {
                    const perCycle = Math.floor(group.length / numCycles);
                    const extra = group.length % numCycles;
                    
                    const start = (cycleIdx * perCycle) + Math.min(cycleIdx, extra);
                    const count = perCycle + (cycleIdx < extra ? 1 : 0);
                    
                    if (count > 0) {
                        cycleQuestions.push(...group.slice(start, start + count));
                    }
                });

                // Append all review questions to this cycle (no partitioning)
                cycleQuestions.push(...reviewQuestions);

                // Maintain original order/sequencing within the slice
                cycleQuestions.sort((a, b) => (a.order || 0) - (b.order || 0));
                selectedQuestions = cycleQuestions.map((q, idx) => ({ ...q, order: idx + 1 }));
            }

           Logger.printInfo(`Generated ${selectedQuestions.length} Questions for Designation ${templateConfig.designation} (Cycle ${cycleInfo.cycleOrder}/${actualTotalCycles})`);
        }
        return selectedQuestions;
    }

    return [];
};

/**
 * Static method: Get questions for specific quarter (intelligent rotation)
 * DEPRECATED: Use QuestionBank.selectQuestionsForReview instead
 */
QuestionTemplateSchema.statics.getQuestionsForQuarter = async function (designationId, cycleOrder, targetAudience, categoryIds = null, competencyIds = null) {
    // This method is deprecated and should not be used. 
    // Logic has been moved to QuestionTemplateSchema.statics.generateQuestions which uses QuestionBank.selectQuestionsForReview
    return [];
};

/**
 * Static method: Get questions for bi-annual cycles (2 cycles per year)
 * DEPRECATED: Use QuestionBank.selectQuestionsForReview instead
 */
QuestionTemplateSchema.statics.getQuestionsForBiAnnual = async function (designationId, cycleOrder, targetAudience, categoryIds = null, competencyIds = null) {
    // This method is deprecated and should not be used. 
    // Logic has been moved to QuestionTemplateSchema.statics.generateQuestions which uses QuestionBank.selectQuestionsForReview
    return [];
};

/**
 * Static method: Get competency categories for designation
 */
QuestionTemplateSchema.statics.getCompetencyCategoriesForDesignation = async function (designationId) {
    const CompetencieCategory = mongoose.model("competencieCategory");

    // Get all competency categories (we'll filter by designation later)
    const categories = await CompetencieCategory.find({});

    return categories;
};

/**
 * Static method: Get core competency categories
 */
QuestionTemplateSchema.statics.getCoreCompetencyCategories = async function () {
    const CompetencieCategory = mongoose.model("competencieCategory");

    // Get all competency categories (we'll filter by isCore later)
    const categories = await CompetencieCategory.find({});

    return categories;
};

/**
 * Static method: Get general questions
 */
QuestionTemplateSchema.statics.getGeneralQuestions = async function () {
    const QuestionBank = mongoose.model("QuestionBank");

    const questions = await QuestionBank.find({
        questionType: 'general',
        isActive: true
    });

    return questions;
};

/**
 * Static method: Select questions for review
 */
QuestionTemplateSchema.statics.selectQuestionsForReview = async function (categoryIds, cycleInfo, limit, targetAudience) {
    const QuestionBank = mongoose.model("QuestionBank");

    const questions = await QuestionBank.find({
        competencyCategory: { $in: categoryIds },
        isActive: true,
        targetAudience: { $in: [targetAudience, "all"] }
    })
        .limit(limit)
        .populate('competencyCategory');

    return questions;
};

const QuestionTemplate = mongoose.model("QuestionTemplate", QuestionTemplateSchema);

module.exports = { QuestionTemplate };
