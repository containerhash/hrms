const { default: mongoose } = require("mongoose");

const amplitudeTestResultSchema = new mongoose.Schema(
  {
    testId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "AmplitudeTest",
      required: true,
    },
    applicantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Applicant",
      required: true,
    },
    evaluatorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    attemptNumber: {
      type: Number,
      default: 1,
    },
    startTime: {
      type: Date,
      required: true,
    },
    submissionTime: {
      type: Date,
      required: true,
    },
    timeTaken: {
      type: Number, // in minutes
      required: true,
    },
    answers: [
      {
        question: {
          type: String,
          required: true,
        },
        answer: {
          type: String,
          required: true,
        },
        score: {
          type: Number,
          required: true,
        },
        feedback: {
          type: String,
          required: true,
        },
        timeSpent: {
          type: Number, // in minutes
          default: 0,
        },
        isCorrect: {
          type: Boolean,
          default: false,
        },
        evaluationNotes: String,
      },
    ],
    totalScore: {
      type: Number,
      required: true,
    },
    maxPossibleScore: {
      type: Number,
      required: true,
    },
    percentageScore: {
      type: Number,
      required: true,
    },
    passed: {
      type: Boolean,
      required: true,
    },
    overallFeedback: {
      type: String,
      required: true,
    },
    strengths: [String],
    areasForImprovement: [String],
    recommendations: String,
    status: {
      type: String,
      enum: ["pending", "evaluated", "archived", "disqualified"],
      default: "pending",
    },
    isLateSubmission: {
      type: Boolean,
      default: false,
    },
    lateSubmissionPenalty: {
      type: Number,
      default: 0,
    },
    finalScore: {
      type: Number,
      required: true,
    },
    evaluationDate: {
      type: Date,
      default: Date.now,
    },
    nextSteps: {
      type: String,
      enum: ["proceed", "retest", "reject"],
      default: "proceed",
    },
  },
  { timestamps: true }
);

const AmplitudeTestResult = mongoose.model(
  "AmplitudeTestResult",
  amplitudeTestResultSchema
);

module.exports = AmplitudeTestResult;
