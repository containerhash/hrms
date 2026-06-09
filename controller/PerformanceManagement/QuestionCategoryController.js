const QuestionCategory = require('../../model/PerformanceManagement/QuestionCategory');
const QuestionBank = require('../../model/PerformanceManagement/QuestionBank');
const Logger = require("../../../logger")("QuestionCategoryController.js");

/**
 * Question Category Controller
 * 
 * Handles CRUD operations for dynamic question categories.
 * Admins can manage categories with protection for system categories and categories in use.
 */
class QuestionCategoryController {
    
    /**
     * Get all active question categories
     */
    static async getQuestionCategories(req, res) {
        try {
            const { includeInactive = false } = req.query;
            
            let query = {};
            if (includeInactive !== 'true') {
                query.isActive = true;
            }
            
            const categories = await QuestionCategory.find(query)
                .sort({ sortOrder: 1, name: 1 })
                .populate('createdBy', 'userName email')
                .populate('updatedBy', 'userName email');
            
            res.status(200).json({
                success: true,
                data: categories
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to fetch question categories",
                error: error.message
            });
        }
    }
    
    /**
     * Get single question category by ID
     */
    static async getQuestionCategoryById(req, res) {
        try {
            const { id } = req.params;
            
            const category = await QuestionCategory.findById(id)
                .populate('createdBy', 'userName email')
                .populate('updatedBy', 'userName email');
            
            if (!category) {
                return res.status(404).json({
                    success: false,
                    message: "Question category not found"
                });
            }
            
            res.status(200).json({
                success: true,
                data: category
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to fetch question category",
                error: error.message
            });
        }
    }
    
    /**
     * Create new question category
     */
    static async createQuestionCategory(req, res) {
        try {
            const { name, description, isActive = true } = req.body;
            
            // Validate required fields
            if (!name || name.trim() === '') {
                return res.status(400).json({
                    success: false,
                    message: "Category name is required"
                });
            }
            
            // Check for duplicate name
            const existingCategory = await QuestionCategory.findOne({ 
                name: { $regex: new RegExp(`^${name.trim()}$`, 'i') }
            });
            
            if (existingCategory) {
                return res.status(400).json({
                    success: false,
                    message: "Category with this name already exists"
                });
            }
            
            const category = new QuestionCategory({
                name: name.trim(),
                description: description?.trim() || '',
                isActive,
                createdBy: req.user?._id || null
            });
            
            await category.save();
            
            res.status(201).json({
                success: true,
                message: "Question category created successfully",
                data: category
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to create question category",
                error: error.message
            });
        }
    }
    
    /**
     * Update question category
     */
    static async updateQuestionCategory(req, res) {
        try {
            const { id } = req.params;
            const { name, description, isActive } = req.body;
            
            const category = await QuestionCategory.findById(id);
            
            if (!category) {
                return res.status(404).json({
                    success: false,
                    message: "Question category not found"
                });
            }
            
            // Prevent editing system categories (except for basic properties)
            if (category.isSystem && (name !== category.name || !isActive)) {
                return res.status(400).json({
                    success: false,
                    message: "Cannot modify system category name or deactivate it"
                });
            }
            
            // Check for duplicate name (if name is being changed)
            if (name && name.trim() !== category.name) {
                const existingCategory = await QuestionCategory.findOne({ 
                    name: { $regex: new RegExp(`^${name.trim()}$`, 'i') },
                    _id: { $ne: id }
                });
                
                if (existingCategory) {
                    return res.status(400).json({
                        success: false,
                        message: "Category with this name already exists"
                    });
                }
            }
            
            // Update fields
            if (name) category.name = name.trim();
            if (description !== undefined) category.description = description.trim();
            if (isActive !== undefined) category.isActive = isActive;
            
            category.updatedBy = req.user?._id;
            await category.save();
            
            res.status(200).json({
                success: true,
                message: "Question category updated successfully",
                data: category
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to update question category",
                error: error.message
            });
        }
    }
    
    /**
     * Delete question category
     */
    static async deleteQuestionCategory(req, res) {
        try {
            const { id } = req.params;
            
            const category = await QuestionCategory.findById(id);
            
            if (!category) {
                return res.status(404).json({
                    success: false,
                    message: "Question category not found"
                });
            }
            
            // Prevent deletion of system categories
            if (category.isSystem) {
                return res.status(400).json({
                    success: false,
                    message: "Cannot delete system category"
                });
            }
            
            // Check if category has questions assigned
            const questionCount = await QuestionBank.countDocuments({ 
                competencyCategory: category._id,
                isActive: true 
            });
            
            if (questionCount > 0) {
                return res.status(400).json({
                    success: false,
                    message: `Cannot delete category. It has ${questionCount} question(s) assigned to it.`
                });
            }
            
            await QuestionCategory.findByIdAndDelete(id);
            
            res.status(200).json({
                success: true,
                message: "Question category deleted successfully"
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to delete question category",
                error: error.message
            });
        }
    }
    
    /**
     * Update question counts for all categories
     */
    static async updateQuestionCounts(req, res) {
        try {
            await QuestionCategory.updateQuestionCounts();
            
            res.status(200).json({
                success: true,
                message: "Question counts updated successfully"
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to update question counts",
                error: error.message
            });
        }
    }
    
    /**
     * Reorder categories
     */
    static async reorderCategories(req, res) {
        try {
            const { categoryOrders } = req.body; // Array of { id, sortOrder }
            
            if (!Array.isArray(categoryOrders)) {
                return res.status(400).json({
                    success: false,
                    message: "Invalid category orders format"
                });
            }
            
            const updatePromises = categoryOrders.map(({ id, sortOrder }) => 
                QuestionCategory.findByIdAndUpdate(id, { sortOrder })
            );
            
            await Promise.all(updatePromises);
            
            res.status(200).json({
                success: true,
                message: "Categories reordered successfully"
            });
        } catch (error) {
            Logger.printError(error, req);
            res.status(500).json({
                success: false,
                message: "Failed to reorder categories",
                error: error.message
            });
        }
    }
}

module.exports = QuestionCategoryController;
