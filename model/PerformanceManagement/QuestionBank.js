const mongoose = require("mongoose");
const { Schema } = mongoose;
const Logger = require("../../../logger")("QuestionBank.js");

const QuestionBankSchema = new Schema({
    question: {
        type: String,
        required: true,
        trim: true
    },
    competencyCategory: {
        type: Schema.Types.ObjectId,
        ref: "competencieCategory",
        required: false
    },
    competencies: [{
        type: Schema.Types.ObjectId,
        ref: 'competencie'
    }],
    questionCategory: {
        type: String,
        enum: ["competency", "review", "feedback", "general", "custom", "performance", "development", "behavioral", "technical"],
        default: "competency"
    },
    questionType: {
        type: String,
        enum: ["rating", "text", "binary", "multiple_choice", "general"],
        default: "rating"
    },
    options: [{
        type: String, // For multiple choice
        trim: true
    }],
    minRating: {
        type: Number,
        default: 1
    },
    maxRating: {
        type: Number,
        default: 5
    },
    weightage: {
        type: Number,
        min: 0,
        max: 100,
        default: 0
    },
    isActive: {
        type: Boolean,
        default: true
    },
    targetAudience: {
        type: String,
        enum: ["self", "peer", "manager", "360_degree", "all"],
        default: "all"
    },
    // Tracking usage to avoid repetition
    usageHistory: [{
        reviewCycleId: {
            type: Schema.Types.ObjectId,
            ref: "ReviewCycle"
        },
        cycleOrder: Number, // 1, 2, 3, 4
        bsYear: Number,
        usedAt: Date,
        reviewCount: Number // How many reviews used this question
    }],
    createdBy: {
        type: Schema.Types.ObjectId,
        ref: "userModel",
        required: true
    }
}, {
    timestamps: true,
    collection: "question_bank"
});

// Indexes for intelligent selection
QuestionBankSchema.index({ competencyCategory: 1, isActive: 1 });
QuestionBankSchema.index({ competencies: 1, isActive: 1 });
QuestionBankSchema.index({ "usageHistory.reviewCycleId": 1 });

/**
 * Static method: Get eligible questions excluding those used in current cycle
 */
QuestionBankSchema.statics.getEligibleQuestions = async function (categoryId, excludeOptions = {}, limit = 5) {
    const filter = {
        competencyCategory: categoryId,
        isActive: true
    };

    if (excludeOptions.reviewCycleId) {
        // Exclude questions used in this specific cycle
        filter["usageHistory"] = {
            $not: {
                $elemMatch: {
                    reviewCycleId: excludeOptions.reviewCycleId,
                    cycleOrder: excludeOptions.cycleOrder
                }
            }
        };
    }

    return this.find(filter)
        .limit(limit)
        .populate("competencyCategory", "title")
        .populate("competencies", "title");
};

/**
 * Static method: Select random questions for a review
 * Implements the exclusion algorithm for yearly rotation
 * @param {Array} competencyIds - Array of Competency IDs (preferred) or Category IDs
 * @param {Object} cycleInfo - { reviewCycleId, cycleOrder, bsYear }
 * @param {Number} questionsPerCompetency - Treated as 'totalPartitionSegments' (Total Cycles) for dynamic calculation
 * @param {String} targetAudience - Filter by audience (optional)
 * @param {Boolean} useCategories - If true, treats competencyIds as categoryIds (backward compatibility)
 */
QuestionBankSchema.statics.selectQuestionsForReview = async function (
    ids,
    cycleInfo,
    totalPartitionSegments = 4,
    targetAudience = null,
    useCategories = false
) {
    const idField = useCategories ? "competencyCategory" : "competencies";

    // 1. Construct filter to find ALL questions related to any of the target IDs
    const filter = {
        isActive: true,
        $or: [
            { [idField]: { $in: ids } }
        ]
    };

    // If searching by competency, also broaden to its category to pick up general category-level questions
    if (!useCategories) {
        filter.$or.push({ competencyCategory: { $in: ids } });
    }

    // 2. Intelligent Audience Mapping
    // Many review cycles use 'direct_report' or custom segment names.
    // QuestionBank typically uses 'manager', 'self', or 'peer'.
    let audiencesToSearch = ["all"];
    if (targetAudience) {
        // If "all", include every standard audience
        if (targetAudience === "all") {
            audiencesToSearch.push("self", "manager", "peer", "360_degree", "direct_report");
        } else {
            audiencesToSearch.push(targetAudience);

            // Mapping: Who is reviewing? 
            if (targetAudience === "direct_report" || targetAudience === "manager") {
                audiencesToSearch.push("manager", "direct_report");
            }

            if (targetAudience === "self") {
                audiencesToSearch.push("self");
            }

            if (targetAudience === "peer") {
                audiencesToSearch.push("peer");
            }
        }
    }

    // De-duplicate audience list
    filter.targetAudience = { $in: [...new Set(audiencesToSearch.filter(Boolean))] };

    // filter.targetAudience = ... already set above
    // console.log(`[QuestionBank] Filter:`, JSON.stringify(filter));

    // 2. Fetch all possible candidates
    let pool = await this.find(filter);
    // console.log(`[QuestionBank] Pool: ${pool.length}`);
    if (pool.length === 0) return [];

    // 3. Sort candidates to ensure deterministic but fair selection
    // Priority: Least recently used first, then deterministic ID sort
    pool.sort((a, b) => {
        const aLastUsed = a.usageHistory && a.usageHistory.length > 0
            ? Math.max(...a.usageHistory.map(u => u.usedAt?.getTime() || 0))
            : 0;
        const bLastUsed = b.usageHistory && b.usageHistory.length > 0
            ? Math.max(...b.usageHistory.map(u => u.usedAt?.getTime() || 0))
            : 0;

        if (aLastUsed !== bLastUsed) return aLastUsed - bLastUsed;
        return a._id.toString().localeCompare(b._id.toString());
    });

    // 4. Exclusion logic: Avoid questions used in the immediately preceding cycle of the same type/year
    if (cycleInfo.cycleOrder > 1) {
        const preferredPool = pool.filter(q => {
            const usedInPrev = q.usageHistory?.some(
                u => u.reviewCycleId?.toString() === cycleInfo.reviewCycleId?.toString()
                    && u.cycleOrder === (cycleInfo.cycleOrder - 1)
            );
            return !usedInPrev;
        });

        // If we have enough variety, use the preferred pool
        if (preferredPool.length >= Math.ceil(pool.length / totalPartitionSegments)) {
            pool = preferredPool;
        }
    }

    // 5. Calculate Slice Parameters with Random Distribution
    // TotalQuestions / TotalCycles (e.g. 40 / 4 = 10 questions per cycle)
    const limit = Math.ceil(pool.length / totalPartitionSegments);
    // Logger.printInfo(`Distribution: ${pool.length} Total / ${totalPartitionSegments} Cycles (Order: ${cycleInfo.cycleOrder})`);
    
    // Special case: cycleOrder 0 means return questions for entire year (no distribution)
    if (cycleInfo.cycleOrder === 0) {
        // console.log(`[QuestionBank] Full year selection: ${pool.length}`);
        return pool.map((q, index) => ({
            ...(q._doc || q),
            order: index + 1
        }));
    }
    
    // Create random distribution across all cycles
    // For regeneration, use cycleOrder + bsYear + timestamp for truly random distribution each time
    const seed = cycleInfo.cycleOrder + (cycleInfo.bsYear * 1000) + Date.now();
    const seededRandom = (index) => {
        const x = Math.sin(seed + index) * 10000;
        return x - Math.floor(x);
    };
    
    // Create seeded shuffle for this specific cycle
    const seededShuffledPool = [...pool].sort((a, b) => {
        const aIndex = pool.findIndex(p => p._id.toString() === a._id.toString());
        const bIndex = pool.findIndex(p => p._id.toString() === b._id.toString());
        return seededRandom(aIndex) - seededRandom(bIndex);
    });

    const selected = [];
    // Take first 'limit' questions from seeded shuffled pool
    for (let i = 0; i < limit && i < seededShuffledPool.length; i++) {
        selected.push(seededShuffledPool[i]);
    }

    return selected;
};

/**
 * Instance method: Record usage of this question
 * @param {Object} cycleInfo - { reviewCycleId, cycleOrder, bsYear }
 */
QuestionBankSchema.methods.recordUsage = async function (cycleInfo) {
    const existingUsage = this.usageHistory.find(
        u => u.reviewCycleId?.toString() === cycleInfo.reviewCycleId?.toString()
            && u.cycleOrder === cycleInfo.cycleOrder
    );

    if (existingUsage) {
        existingUsage.reviewCount += 1;
    } else {
        this.usageHistory.push({
            reviewCycleId: cycleInfo.reviewCycleId,
            cycleOrder: cycleInfo.cycleOrder,
            bsYear: cycleInfo.bsYear,
            usedAt: new Date(),
            reviewCount: 1
        });
    }

    return this.save();
};

const QuestionBank = mongoose.model("QuestionBank", QuestionBankSchema);

module.exports = QuestionBank;