const QuestionBank = require("../../model/PerformanceManagement/QuestionBank");
const { Competencies, CompetencieCategory } = require("../../model/competencies");
const Employee = require("../../model/Employee/Employee");
const Logger = require("../../../logger")("QuestionBankController.js");

/**
 * Question Bank Controller
 * 
 * Handles CRUD operations for the centralized question bank
 * and provides question selection algorithms for review assignment.
 */
class QuestionBankController {
    /**
     * Create a new question in the bank
     */
    static async createQuestion(req, res) {
        try {
            const {
                question,
                description,
                questionCategory,
                questionType,
                type,
                allowComments,
                options,
                minRating,
                maxRating,
                weightage,
                competencyCategory,
                competencies,
                targetAudience,
                isRequired
            } = req.body;

            // Map questionCategory to competencyCategory if provided
            let finalCompetencyCategory = competencyCategory;
            if (questionCategory && questionType === 'competency') {
                finalCompetencyCategory = questionCategory;
            } else if (questionCategory && questionType !== 'competency') {
                // For non-competency questions, don't set competencyCategory
                finalCompetencyCategory = null;
            }

            // Validate competency category exists (only for competency questions)
            if (questionType === 'competency' && finalCompetencyCategory) {
                const category = await CompetencieCategory.findById(finalCompetencyCategory);
                if (!category) {
                    return res.status(400).json({
                        success: false,
                        message: "Invalid competency category"
                    });
                }
            }

            const newQuestion = new QuestionBank({
                question,
                description,
                questionCategory: questionCategory || "competency",
                questionType: questionType || "competency",
                type: type || "text",
                allowComments: allowComments || false,
                options: options || [],
                minRating: minRating || 1,
                maxRating: maxRating || 5,
                weightage: weightage || 0,
                competencyCategory: finalCompetencyCategory,
                competencies: competencies || [],
                targetAudience: targetAudience || "all",
                isRequired: isRequired || false,
                createdBy: req.user.empId
            });

            await newQuestion.save();

            // Populate for response
            await newQuestion.populate("competencyCategory", "title");
            await newQuestion.populate("competencies", "title");

            res.status(201).json({
                success: true,
                message: "Question created successfully",
                data: newQuestion
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to create question",
                error: error.message
            });
        }
    }

    /**
     * Get all questions with filtering
     */
    static async getQuestions(req, res) {
        try {
            const {
                categoryId,
                targetAudience,
                reviewType,
                isActive,
                search,
                page = 1,
                limit = 20
            } = req.query;

            const filter = {};
            if (categoryId && categoryId !== 'all') filter.competencyCategory = categoryId;
            if (targetAudience && targetAudience !== 'all') filter.targetAudience = targetAudience;
            if (reviewType) filter.reviewTypes = reviewType;
            if (isActive !== undefined) filter.isActive = isActive === "true";
            if (search) {
                filter.$or = [
                    { question: { $regex: search, $options: "i" } },
                    { description: { $regex: search, $options: "i" } }
                ];
            }

            const skip = (parseInt(page) - 1) * parseInt(limit);

            const [questions, total] = await Promise.all([
                QuestionBank.find(filter)
                    .populate("competencyCategory", "title description")
                    .populate("competencies", "title")
                    .populate("createdBy", "userName email")
                    .sort({ createdAt: -1 })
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
                message: "Failed to fetch questions"
            });
        }
    }

    /**
     * Get a single question by ID
     */
    static async getQuestionById(req, res) {
        try {
            const { id } = req.params;

            const question = await QuestionBank.findById(id)
                .populate("competencyCategory", "title description")
                .populate("competencies", "title description")
                .populate("createdBy", "userName email");

            if (!question) {
                return res.status(404).json({
                    success: false,
                    message: "Question not found"
                });
            }

            res.status(200).json({
                success: true,
                data: question
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to fetch question"
            });
        }
    }

    /**
     * Get questions by competency category
     */
    static async getQuestionsByCompetency(req, res) {
        try {
            const { competencyId } = req.params;
            const { includeInactive } = req.query;

            const filter = {
                $or: [
                    { competencyCategory: competencyId },
                    { competencies: competencyId }
                ]
            };

            if (!includeInactive) {
                filter.isActive = true;
            }

            const questions = await QuestionBank.find(filter)
                .populate("competencyCategory", "title")
                .populate("competencies", "title")
                .sort({ createdAt: -1 });

            res.status(200).json({
                success: true,
                data: questions,
                count: questions.length
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to fetch questions by competency"
            });
        }
    }

    /**
     * Select questions for a review based on employee's designation
     * Implements the rotation algorithm with quarterly exclusion
     */
    static async selectQuestionsForReview(req, res) {
        try {
            const { employeeId } = req.params;
            const {
                reviewCycleId,
                cycleOrder,
                bsYear,
                targetAudience,
                questionsPerCategory = 3
            } = req.query;

            // Get employee with designation
            const employee = await Employee.findById(employeeId).populate("designation");
            if (!employee) {
                return res.status(404).json({
                    success: false,
                    message: "Employee not found"
                });
            }

            // Get competencies linked to the employee's designation
            const competencies = await Competencies.find({
                designation: employee.designation?._id
            }).populate("category");

            if (competencies.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: "No competencies found for this employee's designation"
                });
            }

            // Get unique category IDs
            const categoryIds = [...new Set(competencies.map(c => c.category?._id?.toString()))].filter(Boolean);

            // Use the model's static method to select questions
            const cycleInfo = {
                reviewCycleId,
                cycleOrder: parseInt(cycleOrder) || 1,
                bsYear: parseInt(bsYear)
            };

            const selectedQuestions = await QuestionBank.selectQuestionsForReview(
                categoryIds,
                cycleInfo,
                parseInt(questionsPerCategory),
                targetAudience
            );

            res.status(200).json({
                success: true,
                data: selectedQuestions,
                meta: {
                    employeeId,
                    designationId: employee.designation?._id,
                    competencyCategories: categoryIds,
                    totalSelected: selectedQuestions.length
                }
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to select questions for review"
            });
        }
    }

    /**
     * Update a question
     */
    static async updateQuestion(req, res) {
        try {
            const { id } = req.params;
            const { questionCategory, ...otherData } = req.body;
            
            // Map questionCategory to competencyCategory if provided
            const updateData = { 
                ...otherData, 
                updatedBy: req.user.empId 
            };
            
            // Always include questionCategory if provided
            if (questionCategory) {
                updateData.questionCategory = questionCategory;
            }
            
            // Only set competencyCategory if questionCategory is provided and it's a competency question
            if (questionCategory && otherData.questionType === 'competency') {
                updateData.competencyCategory = questionCategory;
            } else if (questionCategory && otherData.questionType !== 'competency') {
                // For non-competency questions, set competencyCategory to null
                updateData.competencyCategory = null;
            }

            const question = await QuestionBank.findByIdAndUpdate(
                id,
                updateData,
                { new: true, runValidators: true }
            )
                .populate("competencyCategory", "title")
                .populate("competencies", "title");

            if (!question) {
                return res.status(404).json({
                    success: false,
                    message: "Question not found"
                });
            }

            res.status(200).json({
                success: true,
                message: "Question updated successfully",
                data: question
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to update question"
            });
        }
    }

    /**
     * Delete a question (soft delete by setting isActive to false)
     */
    static async deleteQuestion(req, res) {
        try {
            const { id } = req.params;
            const { hardDelete } = req.query;

            if (hardDelete === "true") {
                await QuestionBank.findByIdAndDelete(id);
            } else {
                await QuestionBank.findByIdAndUpdate(id, {
                    isActive: false,
                    updatedBy: req.user._id
                });
            }

            res.status(200).json({
                success: true,
                message: "Question deleted successfully"
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to delete question"
            });
        }
    }

    /**
     * Bulk create questions
     */
    static async bulkCreateQuestions(req, res) {
        try {
            const { questions } = req.body;

            if (!Array.isArray(questions) || questions.length === 0) {
                return res.status(400).json({
                    success: false,
                    message: "Please provide an array of questions"
                });
            }

            const questionsWithAudit = questions.map(q => ({
                ...q,
                createdBy: req.user._id
            }));

            const createdQuestions = await QuestionBank.insertMany(questionsWithAudit);

            res.status(201).json({
                success: true,
                message: `${createdQuestions.length} questions created successfully`,
                data: createdQuestions
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to bulk create questions"
            });
        }
    }

    /**
     * Get question usage statistics
     */
    static async getQuestionStats(req, res) {
        try {
            const stats = await QuestionBank.aggregate([
                {
                    $group: {
                        _id: "$competencyCategory",
                        totalQuestions: { $sum: 1 },
                        activeQuestions: {
                            $sum: { $cond: ["$isActive", 1, 0] }
                        },
                        ratingQuestions: {
                            $sum: { $cond: [{ $eq: ["$type", "rating"] }, 1, 0] }
                        },
                        textQuestions: {
                            $sum: { $cond: [{ $eq: ["$type", "text"] }, 1, 0] }
                        }
                    }
                },
                {
                    $lookup: {
                        from: "competenciecategories",
                        localField: "_id",
                        foreignField: "_id",
                        as: "category"
                    }
                },
                {
                    $unwind: {
                        path: "$category",
                        preserveNullAndEmptyArrays: true
                    }
                },
                {
                    $project: {
                        categoryId: "$_id",
                        categoryName: "$category.title",
                        totalQuestions: 1,
                        activeQuestions: 1,
                        ratingQuestions: 1,
                        textQuestions: 1
                    }
                }
            ]);

            const totalStats = {
                totalQuestions: stats.reduce((acc, s) => acc + s.totalQuestions, 0),
                activeQuestions: stats.reduce((acc, s) => acc + s.activeQuestions, 0),
                categories: stats.length
            };

            res.status(200).json({
                success: true,
                data: {
                    byCategory: stats,
                    totals: totalStats
                }
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to fetch question statistics"
            });
        }
    }
}

module.exports = QuestionBankController;
