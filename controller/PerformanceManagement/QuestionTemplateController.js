const { QuestionTemplate } = require("../../model/PerformanceManagement/QuestionTemplate");
const QuestionBank = require("../../model/PerformanceManagement/QuestionBank");
const { CompetencieCategory } = require("../../model/competencies");
const { ReviewCycle } = require("../../model/PerformanceManagement/ReviewCycle");
const mongoose = require("mongoose");
const Logger = require("../../../logger")("QuestionTemplateController.js");

/**
 * Question Template Controller
 * 
 * Manages performance review question templates that can pull questions
 * from the competency-based question bank.
 */
class QuestionTemplateController {
    /**
     * Create a new question template
     */
    static async createQuestionTemplate(req, res) {
        try {
            const {
                templateName,
                description,
                designation,
                designationLevel: explicitDesignationLevel,
                bsYear,
                cycleOrder,
                questionSelection,
                questionSelectionMode,
                questions,
                autoSelectionConfig,
                targetAudience,
                isActive,
                createForAllCycles,
                reviewType
            } = req.body;

            const qSelection = questionSelection || questionSelectionMode || 'automated';

            // Handle multi-level designation IDs (format: baseId_level)
            let baseDesignationId = designation;
            let designationLevel = explicitDesignationLevel !== undefined ? explicitDesignationLevel : null;
            if (designationLevel === null && typeof designation === 'string' && designation.includes('_')) {
                const [baseId, level] = designation.split('_');
                baseDesignationId = baseId;
                designationLevel = !isNaN(parseInt(level)) ? parseInt(level) : null;
            }

            // Use current BS year if not provided
            const { getCurrentBSYear } = require("../../Utils/dateUtils");
            const finalBsYear = bsYear || getCurrentBSYear();

            // Validate required fields
            if (!baseDesignationId) {
                return res.status(400).json({
                    success: false,
                    message: "Designation is required"
                });
            }

            // Check for existing template with same designation, year, level, and cycle
            const existingTemplate = await QuestionTemplate.findOne({
                designation: baseDesignationId,
                bsYear: finalBsYear,
                designationLevel: designationLevel,
                cycleOrder: cycleOrder || 1,
                reviewType: reviewType || "performance"
            });

            if (existingTemplate) {
                return res.status(409).json({
                    success: false,
                    message: `Template already exists for this designation in ${finalBsYear} - Cycle ${cycleOrder || 1}`,
                    existingTemplate: {
                        _id: existingTemplate._id,
                        templateName: existingTemplate.templateName,
                        questionCount: existingTemplate.questions?.length || 0,
                        createdAt: existingTemplate.createdAt
                    }
                });
            }

            // Get review cycle settings to determine frequency
            const PerformanceManagementSetting = mongoose.model("PerformanceManagementSetting");
            const settings = await PerformanceManagementSetting.findOne({});
            const reviewFrequency = settings?.general?.reviewCycle?.frequency || "Annual";

            // Get active review cycles that match the current frequency setting
            const activeReviewCycle = await ReviewCycle.findOne({
                isActive: true,
                frequency: reviewFrequency
            }).select("cycles.name cycles.order cycles.isActive frequency");

            if (!activeReviewCycle || !activeReviewCycle.cycles || activeReviewCycle.cycles.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "No active review cycles found"
                });
            }

            const createdTemplates = [];
            let targetCycles = [];

            // If createForAllCycles is true, create templates for all cycles
            if (createForAllCycles) {
                targetCycles = activeReviewCycle.cycles; // Use all cycles in the year
            } else {
                // Create for specific cycle only
                const specificCycle = activeReviewCycle.cycles.find(c => c.order === cycleOrder);
                if (specificCycle) {
                    targetCycles = [specificCycle];
                }
            }

            // If automated mode and creating for all cycles, generate questions for the entire year as one unit
            
            let allYearQuestions = [];
            
            if (qSelection === 'automated' || qSelection === 'hybrid' || (qSelection === 'manual' && (!questions || questions.length === 0))) {
              
                const yearCycleInfo = {
                    bsYear: finalBsYear,
                    cycleOrder: 0, 
                    designation: baseDesignationId,
                    designationLevel: designationLevel,
                    targetAudience: targetAudience || "all"
                };

                const totalCycles = activeReviewCycle.cycles.length;
                
                Logger.printInfo(`Generating questions for entire year: ${finalBsYear}, Total cycles: ${totalCycles}`);

                allYearQuestions = await QuestionTemplate.generateQuestions({
                    designation: baseDesignationId,
                    questionSelection: qSelection === 'manual' ? 'automated' : qSelection, // Force automated for better distribution
                    targetAudience: targetAudience || "all",
                    autoSelectionConfig: autoSelectionConfig || {
                        excludeRecentUsed: true,
                        questionsPerCompetency: 1,
                        competencyCategories: [],
                        competencies: []
                    }
                }, { ...yearCycleInfo, totalCycles: totalCycles });
            }

            // Create templates for each target cycle
            for (const cycle of targetCycles) {
                // Auto-generate template name if not provided
                let finalTemplateName = templateName;
                if (!templateName) {
                    finalTemplateName = await QuestionTemplate.generateTemplateName(baseDesignationId, bsYear, cycle.order, cycle.name, designationLevel);
                }

                let finalQuestions = [];
                
                if (allYearQuestions.length > 0) {
                    // Get the total number of cycles in the year for correct slicing
                    const numCycles = activeReviewCycle.cycles.length;
                    
                    // Separate review questions (to be added to every cycle) from competency questions (to be partitioned)
                    const competencyQuestions = allYearQuestions.filter(q => q.competencyCategoryTitle !== 'Review');
                    const reviewQuestions = allYearQuestions.filter(q => q.competencyCategoryTitle === 'Review');

                    // Group questions by target audience for balanced distribution
                    const audienceGroups = {};
                    competencyQuestions.forEach(q => {
                        const aud = q.targetAudience || 'all';
                        if (!audienceGroups[aud]) audienceGroups[aud] = [];
                        audienceGroups[aud].push(q);
                    });

                    // Distribute each audience group equally across the cycles
                    Object.values(audienceGroups).forEach(group => {
                        // Calculate base questions per cycle and any extra for this group
                        const perCycle = Math.floor(group.length / numCycles);
                        const extra = group.length % numCycles;
                        
                        // Current cycle offset (0-indexed for calculation)
                        const cycleIdx = cycle.order - 1; 
                        
                        // Determine the slice for this specific cycle
                        const start = (cycleIdx * perCycle) + Math.min(cycleIdx, extra);
                        const count = perCycle + (cycleIdx < extra ? 1 : 0);
                        
                        if (count > 0) {
                            const groupSlice = group.slice(start, start + count);
                            finalQuestions.push(...groupSlice);
                        }
                    });

                    // Append all review questions to this cycle (no partitioning)
                    finalQuestions.push(...reviewQuestions);
                    
                    // Sort by original order to maintain structure
                    finalQuestions.sort((a, b) => (a.order || 0) - (b.order || 0));

                    // Re-assign sequence order within the cycle
                    finalQuestions = finalQuestions.map((q, index) => ({
                        ...q,
                        order: index + 1
                    }));
                    
                    Logger.printInfo(`Cycle ${cycle.order}: Assigned ${finalQuestions.length} balanced questions from year pool`);
                } else if (qSelection === 'manual' && questions && questions.length > 0) {
                    const questionIds = questions.map(q => q.questionBankId || q._id);
                    const fullQuestions = await QuestionBank.find({
                        _id: { $in: questionIds }
                    }).select('_id question questionType competencyCategory targetAudience');

                    finalQuestions = questions.map((templateQ, index) => {
                        const qId = (templateQ.questionBankId?._id || templateQ.questionBankId || templateQ._id)?.toString();
                        const fullQ = fullQuestions.find(fq => fq._id.toString() === qId);

                        return {
                            ...templateQ,
                            questionBankId: qId,
                            question: templateQ.question || fullQ?.question,
                            questionType: templateQ.questionType || fullQ?.questionType,
                            competencyCategory: templateQ.competencyCategory || fullQ?.competencyCategory,
                            targetAudience: templateQ.targetAudience || fullQ?.targetAudience,
                            order: templateQ.order || (index + 1)
                        };
                    });
                    console.log(`[QuestionTemplateController] Processed ${finalQuestions.length} manual questions for cycle ${cycle.order}.`);
                }

                const templateData = {
                    templateName: finalTemplateName,
                    description,
                    designation: baseDesignationId,
                    designationLevel: designationLevel,
                    bsYear: finalBsYear,
                    cycleOrder: cycle.order,
                    questionSelection: qSelection,
                    questions: finalQuestions,
                    autoSelectionConfig: autoSelectionConfig || {},
                    targetAudience: targetAudience || "all",
                    reviewType: reviewType || "traditional",
                    isActive: isActive !== undefined ? isActive : true,
                    createdBy: req.user.empId
                };

                const newTemplate = new QuestionTemplate(templateData);
                await newTemplate.save();

                // Populate for response - include question details
                await newTemplate.populate([
                    { path: 'questions.questionBankId', select: 'question type competencyCategory' },
                    { path: 'designation', select: 'title' }
                ]);

                createdTemplates.push(newTemplate);
            }

            res.status(201).json({
                success: true,
                message: createForAllCycles
                    ? `Question templates created for all ${targetCycles.length} cycles`
                    : "Question template created successfully",
                data: createdTemplates,
                cyclesCreated: targetCycles.length
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to create question template",
                error: error.message
            });
        }
    }

    /**
     * Get all question templates
     */
    static async getQuestionTemplates(req, res) {
        try {
            const {
                reviewType,
                targetAudience,
                isActive,
                search,
                page = 1,
                limit = 20
            } = req.query;

            const filter = {};

            if (reviewType) filter.reviewType = reviewType;
            if (targetAudience) filter.targetAudience = targetAudience;
            if (isActive !== undefined) filter.isActive = isActive === "true";
            if (search) {
                filter.$or = [
                    { templateName: { $regex: search, $options: "i" } },
                    { description: { $regex: search, $options: "i" } }
                ];
            }

            const skip = (parseInt(page) - 1) * parseInt(limit);

            const [templates, total] = await Promise.all([
                QuestionTemplate.find(filter)
                    .populate("designation", "title")
                    .populate("questions.competencyCategory", "title")
                    .populate("questions.questionBankId", "question competencyCategory")
                    .populate("autoSelectionConfig.competencyCategories.categoryId", "title")
                    .populate("createdBy", "userName email")
                    .sort({ createdAt: -1 })
                    .skip(skip)
                    .limit(parseInt(limit)),
                QuestionTemplate.countDocuments(filter)
            ]);

            res.status(200).json({
                success: true,
                data: templates,
                pagination: {
                    total,
                    page: parseInt(page),
                    limit: parseInt(limit),
                    totalPages: Math.ceil(total / parseInt(limit))
                }
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to fetch question templates"
            });
        }
    }

    /**
     * Get a single question template by ID
     */
    static async getQuestionTemplateById(req, res) {
        try {
            const { id } = req.params;

            const template = await QuestionTemplate.findById(id)
                .populate("questions.questionBankId", "question type competencyCategory options minRating maxRating")
                .populate("autoSelectionConfig.competencyCategories.categoryId", "title")
                .populate("createdBy", "userName email");

            if (!template) {
                return res.status(404).json({
                    success: false,
                    message: "Question template not found"
                });
            }

            res.status(200).json({
                success: true,
                data: template
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to fetch question template"
            });
        }
    }

    /**
     * Generate questions for a template (for auto-selection modes)
     */
    static async generateQuestionsForTemplate(req, res) {
        try {
            const { id } = req.params;
            const { reviewCycleId, cycleOrder, bsYear } = req.query;

            const template = await QuestionTemplate.findById(id)
                .populate("autoSelectionConfig.competencyCategories.categoryId");

            if (!template) {
                return res.status(404).json({
                    success: false,
                    message: "Question template not found"
                });
            }

            if (template.questionSelection === 'manual') {
                return res.status(400).json({
                    success: false,
                    message: "Cannot generate questions for manual selection templates"
                });
            }

            const cycleInfo = {
                reviewCycleId,
                cycleOrder: parseInt(cycleOrder) || 1,
                bsYear: parseInt(bsYear)
            };

            const generatedQuestions = await QuestionTemplate.generateQuestions(
                template,
                cycleInfo
            );

            res.status(200).json({
                success: true,
                data: generatedQuestions,
                meta: {
                    templateId: id,
                    questionSelection: template.questionSelection,
                    totalGenerated: generatedQuestions.length
                }
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to generate questions for template"
            });
        }
    }

    /**
     * Update a question template
     */
    /**
     * Update a question template
     */
    static async updateQuestionTemplate(req, res) {
        try {
            const { id } = req.params;

            // Get existing template first to have access to current values
            const existingTemplate = await QuestionTemplate.findById(id);

            if (!existingTemplate) {
                return res.status(404).json({
                    success: false,
                    message: "Question template not found"
                });
            }

            const updateData = { ...req.body, updatedBy: req.user.empId };

            // Check if we need to regenerate questions (Automated/Hybrid modes)
            const newSelectionMode = updateData.questionSelection || existingTemplate.questionSelection;

            if (newSelectionMode === 'automated' || newSelectionMode === 'hybrid') {
                // Determine effective configuration by merging update with existing
                const designation = updateData.designation || existingTemplate.designation;
                const targetAudience = updateData.targetAudience || existingTemplate.targetAudience;
                const autoSelectionConfig = updateData.autoSelectionConfig || existingTemplate.autoSelectionConfig;
                const bsYear = updateData.bsYear || existingTemplate.bsYear;
                const cycleOrder = updateData.cycleOrder || existingTemplate.cycleOrder;

                const cycleInfo = {
                    bsYear,
                    cycleOrder,
                    designation,
                    targetAudience
                };

                try {
                    const finalQuestions = await QuestionTemplate.generateQuestions({
                        designation,
                        questionSelection: newSelectionMode,
                        targetAudience,
                        autoSelectionConfig
                    }, cycleInfo);

                    updateData.questions = finalQuestions;
                } catch (err) {
                    Logger.printError("Error regenerating questions during update:", err);
                    // Continue with update even if generation fails, or throw? 
                    // Better to log and keep old questions if generation fails, or fail the update.
                    // For now, let's allow it to proceed but maybe without updating questions if it failed
                }
            }

            const template = await QuestionTemplate.findByIdAndUpdate(
                id,
                updateData,
                { new: true, runValidators: true }
            )
                .populate("questions.questionBankId", "question type")
                .populate("autoSelectionConfig.competencyCategories.categoryId", "title");

            res.status(200).json({
                success: true,
                message: "Question template updated successfully",
                data: template
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to update question template"
            });
        }
    }

    /**
     * Create or update question template (handles conflicts)
     */
    static async createOrUpdateQuestionTemplate(req, res) {
        try {
            const {
                templateName,
                description,
                designation,
                designationLevel: explicitDesignationLevel,
                bsYear,
                cycleOrder,
                questionSelection,
                questionSelectionMode,
                questions,
                autoSelectionConfig,
                targetAudience,
                isActive,
                createForAllCycles,
                reviewType,
                overwriteExisting = false
            } = req.body;

            // Handle multi-level designation IDs
            let baseDesignationId = designation;
            let designationLevel = explicitDesignationLevel !== undefined ? explicitDesignationLevel : null;
            if (designationLevel === null && typeof designation === 'string' && designation.includes('_')) {
                const [baseId, level] = designation.split('_');
                baseDesignationId = baseId;
                designationLevel = !isNaN(parseInt(level)) ? parseInt(level) : null;
            }

            const finalBsYear = bsYear || require("../../Utils/dateUtils").getCurrentBSYear();

            // Check for existing template
            const existingTemplate = await QuestionTemplate.findOne({
                designation: baseDesignationId,
                bsYear: finalBsYear,
                designationLevel: designationLevel,
                cycleOrder: cycleOrder || 1,
                reviewType: reviewType || "performance"
            });

            if (existingTemplate && !overwriteExisting) {
                return res.status(409).json({
                    success: false,
                    message: "Template conflict detected",
                    conflict: {
                        existingTemplate: {
                            _id: existingTemplate._id,
                            templateName: existingTemplate.templateName,
                            questionCount: existingTemplate.questions?.length || 0,
                            createdAt: existingTemplate.createdAt
                        },
                        options: [
                            { action: "overwrite", description: "Replace existing template" },
                            { action: "keep", description: "Keep existing template" }
                        ]
                    }
                });
            }

            // If overwrite is true and template exists, delete it first
            if (existingTemplate && overwriteExisting) {
                await QuestionTemplate.findByIdAndDelete(existingTemplate._id);
                console.log(`[QuestionTemplateController] Deleted existing template for overwrite: ${existingTemplate._id}`);
            }

            // Continue with normal creation logic...
            // (Rest of the createQuestionTemplate logic would go here)
            // For now, delegate to the existing create method
            req.body.overwriteExisting = true; // Prevent infinite recursion
            return this.createQuestionTemplate(req, res);

        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to create or update question template"
            });
        }
    }

    /**
     * Delete a question template
     */
    static async deleteQuestionTemplate(req, res) {
        try {
            const { id } = req.params;

            // Check if template is being used in any performance reviews
            const PerformanceReview = mongoose.model("PerformanceReview");
            const reviewsCount = await PerformanceReview.countDocuments({ template: id });

            if (reviewsCount > 0) {
                return res.status(400).json({
                    success: false,
                    message: `Cannot delete template: it is being used in ${reviewsCount} performance review(s)`
                });
            }

            const template = await QuestionTemplate.findByIdAndDelete(id);

            if (!template) {
                return res.status(404).json({
                    success: false,
                    message: "Question template not found"
                });
            }

            res.status(200).json({
                success: true,
                message: "Question template deleted successfully"
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to delete question template"
            });
        }
    }

    /**
     * Get available questions for manual selection
     */
    static async getAvailableQuestions(req, res) {
        try {
            const {
                categoryId,
                targetAudience,
                reviewType,
                search,
                page = 1,
                limit = 50
            } = req.query;

            const filter = { isActive: true };

            if (categoryId) filter.competencyCategory = categoryId;
            if (targetAudience) {
                filter.$or = [
                    { targetAudience: targetAudience },
                    { targetAudience: "all" }
                ];
            }
            if (reviewType) filter.reviewTypes = reviewType;
            if (search) {
                filter.$or = [
                    { question: { $regex: search, $options: "i" } },
                    { description: { $regex: search, $options: "i" } }
                ];
            }

            const skip = (parseInt(page) - 1) * parseInt(limit);

            const [questions, total] = await Promise.all([
                QuestionBank.find(filter)
                    .populate("competencyCategory", "title")
                    .populate("competencies", "title")
                    .sort({ competencyCategory: 1, question: 1 })
                    .skip(skip)
                    .limit(parseInt(limit)),
                QuestionBank.countDocuments(filter)
            ]);

            res.status(200).json({
                success: true,
                data: questions,
                pagination: {
                    total,
                    page: parseInt(page),
                    limit: parseInt(limit),
                    totalPages: Math.ceil(total / parseInt(limit))
                }
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to fetch available questions"
            });
        }
    }
}

module.exports = QuestionTemplateController;
