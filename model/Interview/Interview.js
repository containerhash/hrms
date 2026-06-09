const mongoose = require("mongoose");
const AutoIncrement = require("mongoose-sequence")(mongoose);

const interviewSchema = new mongoose.Schema(
  {
    interviewId: {
      type: Number,
      unique: true,
    }, // Auto-incremented field
    applicantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "applicantModel",
      required: true,
    },
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "jobModel",
      required: true,
    },
    // Legacy: previously used as type string enum. Now used for flexible round labels.
    interviewRound: {
      type: String,
      required: false,
    },
    // New: admin-defined interview type (free text)
    interviewType: {
      type: String,
    },
    // New: numeric round associated with the interviewType (auto-computed)
    round: {
      type: Number,
      min: 1,
    },
    scheduledDate: {
      type: Date,
      required: true,
    },
    medium: {
      type: String,
      enum: ["Virtual", "In-Person"],
      required: true,
    },
    virtualLink: {
      type: String,
    },
    interviewerId: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Employee",
        required: false,
      },
    ],
    // New: external interviewers by email (non-employee)
    externalInterviewers: [
      {
        type: String,
        lowercase: true,
        trim: true,
      },
    ],
    status: {
      type: String,
      enum: ["Scheduled", "Completed", "Cancelled", "Pending", "Rescheduled"],
      default: "Scheduled",
      required: true,
    },
    schedule: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "scheduleModel",
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

// Auto-increment interviewId field
interviewSchema.plugin(AutoIncrement, { inc_field: "interviewId" });

const Interview = mongoose.model("interviewModel", interviewSchema);
module.exports = Interview;

