const mongoose = require("mongoose");
const { Schema } = mongoose;

/**
 * Question Category Schema
 * 
 * Dynamic categories for organizing questions in the question bank.
 * Admins can create, edit, and delete categories.
 * Categories with assigned questions cannot be deleted.
 */
const QuestionCategorySchema = new Schema({
    name: {
        type: String,
        required: true,
        trim: true,
        unique: true
    },
    description: {
        type: String,
        trim: true
    },
    isActive: {
        type: Boolean,
        default: true
    },
    // System categories cannot be deleted
    isSystem: {
        type: Boolean,
        default: false
    },
    // Track usage for deletion protection
    questionCount: {
        type: Number,
        default: 0
    },
    // Audit fields
    createdBy: {
        type: Schema.Types.ObjectId,
        ref: "userModel"
    },
    updatedBy: {
        type: Schema.Types.ObjectId,
        ref: "userModel"
    }
}, {
    timestamps: true,
    collection: "question_categories"
});

// Indexes for performance
QuestionCategorySchema.index({ isActive: 1, sortOrder: 1 });
QuestionCategorySchema.index({ name: 1 });

// Pre-save middleware to validate system categories
QuestionCategorySchema.pre('save', function(next) {
    if (this.isNew && this.isSystem) {
        // Only allow specific system categories
        const systemCategories = ['general', 'competency'];
        if (!systemCategories.includes(this.name.toLowerCase())) {
            return next(new Error('Invalid system category name'));
        }
    }
    next();
});

// Static method to get active categories
QuestionCategorySchema.statics.getActiveCategories = function() {
    return this.find({ isActive: true }).sort({ sortOrder: 1, name: 1 });
};

// Static method to check if category can be deleted
QuestionCategorySchema.statics.canDeleteCategory = async function(categoryId) {
    const category = await this.findById(categoryId);
    if (!category) return false;
    
    // System categories cannot be deleted
    if (category.isSystem) return false;
    
    // Categories with questions cannot be deleted
    if (category.questionCount > 0) return false;
    
    return true;
};

// Static method to update question counts
QuestionCategorySchema.statics.updateQuestionCounts = async function() {
    const categories = await this.find({});
    
    for (const category of categories) {
        const count = await QuestionBank.countDocuments({ 
            questionType: category.name.toLowerCase(),
            isActive: true 
        });
        
        await this.findByIdAndUpdate(category._id, { questionCount: count });
    }
};

module.exports = mongoose.model('QuestionCategory', QuestionCategorySchema);
