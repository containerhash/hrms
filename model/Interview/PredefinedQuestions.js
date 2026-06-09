const mongoose = require("mongoose");

const predefinedQuestionsSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
  },
  description: {
    type: String,
  },
  questions: [{
    question: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: ["Short Answer", "Long Answer", "Multiple Choice", "Rating"],
      required: true,
    },
    options: [{
      option: String,
      score: Number,
    }], // For multiple choice questions
    required: {
      type: Boolean,
      default: true,
    },
    weightage: {
      type: Number,
      default: 1,
    },
  }],
  interviewId: {
    type: String,
    required: true,
    ref: "Interview",
  },
  createdBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Employee",
    required: true,
  },
  active: {
    type: Boolean,
    default: true,
  },
}, { timestamps: true });

const PredefinedQuestions = mongoose.model("predefinedQuestionsModel", predefinedQuestionsSchema);
module.exports = PredefinedQuestions;
