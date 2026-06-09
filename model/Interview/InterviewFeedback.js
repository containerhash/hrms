const mongoose = require("mongoose");

const candidateAssessmentSchema = new mongoose.Schema({
  criteria: {
    type: String,
    required: true,
    enum: [
      "Understanding",
      "Presentation/ Communication Skills",
      "Professional Impression",
      "Relevant Background/Special Skills set",
      "Flexibility",
      "Organizational fit",
      "Overall Evaluation",
    ],
  },
  comments: {
    type: String,
    default: "",
  },
  rating: {
    type: String,
    enum: ["NS", "S", "VS"],
    required: false,
  },
});

const technicalSkillSchema = new mongoose.Schema({
  question: {
    type: String,
    required: true,
    trim: true,
  },
  rating: {
    type: String,
    enum: ["Poor", "Ok", "Great"],
    required: false,
  },
  remarks: {
    type: String,
    default: "",
  },
});

const finalReviewSchema = new mongoose.Schema({
  overallRating: {
    type: Number,
    required: false,
    min: 0,
    max: 10,
  },
  additionalComments: {
    type: String,
    default: "",
  },
  recommendation: {
    type: String,
    enum: ["Move to Next Round", "Reject", "Hold"],
    required: false,
  },
});

const interviewFeedbackSchema = new mongoose.Schema(
  {
    interviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "interviewModel",
      required: true,
    },
    applicantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "applicantModel",
      required: true,
    },
    interviewerId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    candidateAssessment: [candidateAssessmentSchema],
    technicalSkills: [technicalSkillSchema],
    finalReview: finalReviewSchema,
    submittedAt: {
      type: Date,
      default: Date.now,
    },
    updatedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { timestamps: true }
);

// Indexes for faster querying
interviewFeedbackSchema.index({ interviewId: 1, interviewerId: 1 });
interviewFeedbackSchema.index({ applicantId: 1 });

const InterviewFeedback = mongoose.model(
  "InterviewFeedback",
  interviewFeedbackSchema
);

module.exports = InterviewFeedback;
