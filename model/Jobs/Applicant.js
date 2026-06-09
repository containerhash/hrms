const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const { ApplicationHistory } = require("./ApplicationHistory");

const applicantSchema = new Schema(
  {
    fullName: {
      type: String,
      required: true,
    },
    email: {
      type: String,
      required: true,
    },
    phone: {
      type: Number,
      required: true,
    },
    address: {
      type: String,
      required: true,
    },
    city: {
      type: String,
      required: true,
    },
    state: {
      type: String,
    },
    postal: {
      type: Number,
    },
    linkedIn: {
      type: String,
      required: true,
    },
    yearsOfExperience: {
      type: Number,
      // required: true,
    },
    resume: {
      type: Schema.Types.Mixed,
      required: true,
    },
    coverletter: {
      type: Schema.Types.Mixed,
    },
    status: {
      type: String,
      enum: [
        "confirmed",
        "selected",
        "rejected",
        "pending",
        "hired",
        "did_not_join",
      ],
      default: "pending",
    },
    hiredDate: {
      type: Date,
      default: null,
    },
    didNotJoinDate: {
      type: Date,
      default: null,
    },
    didNotJoinReason: {
      type: String,
      default: null,
    },
    jobId: {
      type: String,
      required: true,
    },

    position: {
      type: String,
      default: "",
    },
    isAdded: {
      type: Boolean,
      default: false,
    },
    sessionNumber: {
      type: Number,
      required: true,
      default: 1,
    },
    remarks: {
      type: String,
      default: "",
    },
    duration: {
      type: String,
      default: "",
    },
    previousApplications: [{
      jobId: String,
      jobTitle: String,
      position: String,
      status: String,
      resume: Schema.Types.Mixed,
      coverletter: Schema.Types.Mixed,
      remarks: String,
      duration: String,
      appliedDate: Date,
      resolvedDate: Date,
      sessionNumber: Number,
      interviews: [{
        interviewId: Number,
        interviewType: String,
        round: Number,
        scheduledDate: Date,
        status: String,
        interviewerName: String,
        feedback: Schema.Types.Mixed,
      }],
      onboarding: Schema.Types.Mixed,
      mergedAt: {
        type: Date,
        default: Date.now
      },
      mergedFrom: String,
    }]
  },
  {
    timestamps: true,
  }
);

// Create compound index to ensure one application per email per job per session
applicantSchema.index(
  { jobId: 1, email: 1, sessionNumber: 1 },
  { unique: true, name: "unique_application_per_session" }
);

// Pre-save hook to validate application doesn't already exist for this session
applicantSchema.pre("save", async function (next) {
  if (this.isNew) {
    const existingApplication = await this.constructor.findOne({
      jobId: this.jobId,
      email: this.email,
      sessionNumber: this.sessionNumber,
    });

    if (existingApplication) {
      const err = new Error(
        "You have already applied to this job in the current session"
      );
      err.name = "DuplicateApplicationError";
      return next(err);
    }
  }
  next();
});

// Add method to track changes
applicantSchema.methods.trackChange = async function (
  userId,
  action,
  notes = ""
) {
  const history = new ApplicationHistory({
    applicantId: this._id,
    action,
    oldStatus: this._originalStatus || this.status,
    newStatus: this.status,
    changedBy: userId || null,
    notes,
    changes: this.getChanges ? this.getChanges() : {},
  });

  await history.save();
  this._originalStatus = this.status;
  return history;
};

// Track status changes
applicantSchema.pre("save", function (next) {
  if (this.isModified("status")) {
    this._originalStatus = this._originalStatus || this.status;
  }
  next();
});

// Track all changes
applicantSchema.methods.getChanges = function () {
  if (!this.isModified()) return {};

  const changes = {};
  const modifiedPaths = this.modifiedPaths();

  for (const path of modifiedPaths) {
    // Skip internal fields
    if (path.startsWith("_")) continue;

    changes[path] = {
      from: this.isNew ? undefined : this.get(path),
      to: this[path],
    };
  }

  return changes;
};

const applicantModel = mongoose.model("applicantModel", applicantSchema);
module.exports = applicantModel;
