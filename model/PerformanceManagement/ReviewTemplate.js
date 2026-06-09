const mongoose = require("mongoose");
const { Schema } = mongoose;

const ReviewQuestionSchema = new Schema({
  question: {
    type: String,
    required: true,
    trim: true,
  },
  description: String,
  type: {
    type: String,
    enum: ["text", "rating", "multiple_choice", "yes_no", "scale"],
    default: "text",
  },
  required: {
    type: Boolean,
    default: false,
  },
  options: [String],
  minRating: {
    type: Number,
    default: 1,
  },
  maxRating: {
    type: Number,
    default: 5,
  },
  weightage: {
    type: Number,
    min: 0,
    max: 100,
    default: 0,
  },
  category: String,
}, { _id: true });

const ReviewTemplateSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    type: {
      type: String,
      required: true,
      enum: ["probation", "quarterly", "mid_year", "annual", "promotion", "project", "skills_assessment", "360_degree"],
    },
    description: String,
    date: Date,
    sections: [
      {
        title: {
          type: String,
          required: true,
        },
        description: String,
        questions: [ReviewQuestionSchema],
      },
    ],
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
    updatedBy: {
      type: Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { timestamps: true }
);

const ReviewTemplate = mongoose.model("ReviewTemplate", ReviewTemplateSchema);

module.exports = { ReviewTemplate };
