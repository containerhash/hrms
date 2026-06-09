const { default: mongoose } = require("mongoose");

const amplitudeTestAssignmentSchema = new mongoose.Schema(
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
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    assignedDate: {
      type: Date,
      default: Date.now,
    },
    deadline: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "in-progress", "completed", "expired"],
      default: "pending",
    },
    startTime: {
      type: Date,
    },
    completionTime: {
      type: Date,
    },
    attempts: {
      type: Number,
      default: 0,
    },
    maxAttempts: {
      type: Number,
      required: true,
    },
    notes: String,
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

// Index for faster queries
amplitudeTestAssignmentSchema.index({ testId: 1, applicantId: 1 });
amplitudeTestAssignmentSchema.index({ status: 1 });
amplitudeTestAssignmentSchema.index({ deadline: 1 });

const AmplitudeTestAssignment = mongoose.model(
  "AmplitudeTestAssignment",
  amplitudeTestAssignmentSchema
);

module.exports = AmplitudeTestAssignment;
