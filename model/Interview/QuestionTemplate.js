const { default: mongoose } = require("mongoose");

const questionTemplateSchema = new mongoose.Schema(
  {
    templateName: { type: String, required: true },
    interviewRound: {
      type: String,
      enum: ["Technical", "HR", "Final"],
      default: "Technical",
    },
    questions: [{ type: String, required: true }],
    notes: { type: String },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
  },
  { timestamps: true }
);

const QuestionTemplate = mongoose.model(
  "InterviewQuestionTemplate",
  questionTemplateSchema
);

module.exports = QuestionTemplate;
