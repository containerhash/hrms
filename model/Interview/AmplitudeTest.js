const { default: mongoose } = require("mongoose");

const amplitudeTestSchema = new mongoose.Schema(
  {
    testName: {
      type: String,
      required: true,
    },
    testType: {
      type: String,
      enum: [
        "Technical",
        "Problem Solving",
        "Analytical",
        "Communication",
        "Leadership",
      ],
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    duration: {
      type: Number, // Duration in minutes
      required: true,
    },
    deadline: {
      type: Date,
    },
    instructions: {
      type: String,
      required: true,
    },
    questions: [
      {
        question: {
          type: String,
          required: true,
        },
        maxScore: {
          type: Number,
          required: true,
        },
        questionType: {
          type: String,
          enum: ["multiple-choice", "open-ended", "coding", "file-upload"],
          default: "open-ended",
        },
        options: [String], // For multiple-choice questions
        correctAnswer: String, // For multiple-choice questions
        evaluationCriteria: String, // For open-ended questions
      },
    ],
    passingThreshold: {
      type: Number,
      required: true,
    },
    maxAttempts: {
      type: Number,
      default: 1,
    },
    isTimed: {
      type: Boolean,
      default: true,
    },
    allowLateSubmission: {
      type: Boolean,
      default: false,
    },
    lateSubmissionPenalty: {
      type: Number,
      default: 0, // Percentage of score to deduct for late submission
    },
    tags: [String], // For categorizing tests
    difficulty: {
      type: String,
      enum: ["beginner", "intermediate", "advanced"],
      default: "intermediate",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },
    status: {
      type: String,
      enum: ["active", "inactive", "draft"],
      default: "active",
    },
    version: {
      type: Number,
      default: 1,
    },
    previousVersions: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "AmplitudeTest",
      },
    ],
  },
  { timestamps: true }
);

const AmplitudeTest = mongoose.model("AmplitudeTest", amplitudeTestSchema);

module.exports = AmplitudeTest;
