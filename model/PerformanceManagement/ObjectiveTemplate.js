const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const KpiSchema = new Schema({
  id: {
    type: String,
    required: false,
  },
  title: {
    type: String,
    required: false,
  },
  description: {
    type: String,
    required: false,
  },
  ratingType: {
    type: String,
    enum: ["numeric", "rating"],
    default: "numeric",
  },
  targetNumber: {
    type: Number,
    required: false,
  },
  measureUnit: {
    type: String,
    required: false,
  },
  targetRating: {
    type: Number,
    required: false,
  },
  allowDecimal: {
    type: Boolean,
    default: false,
  },
  currentRating: {
    type: Number,
    required: false,
  },
  isCustom: {
    type: Boolean,
    required: false,
    default: false,
  },
});

const ObjectiveTemplateSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: false,
    },
    category: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "ObjectiveCategory",
      required: true,
    },
    kpis: [KpiSchema],

    // Template-specific fields
    templateType: {
      type: String,
      enum: ["individual", "team", "organization"],
      default: "individual",
    },
    estimatedDuration: {
      type: String, // e.g., "2 weeks", "1 month", "1 quarter"
      required: false,
    },
    difficulty: {
      type: String,
      enum: ["easy", "medium", "hard"],
      default: "medium",
    },

    // Metadata
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    usageCount: {
      type: Number,
      default: 0,
    },
  },
  { timestamps: true }
);

// Index for better query performance
ObjectiveTemplateSchema.index({ createdBy: 1, isActive: 1 });
ObjectiveTemplateSchema.index({ category: 1 });
ObjectiveTemplateSchema.index({ templateType: 1 });

const ObjectiveTemplate = mongoose.model(
  "ObjectiveTemplate",
  ObjectiveTemplateSchema
);
module.exports = { ObjectiveTemplate };
