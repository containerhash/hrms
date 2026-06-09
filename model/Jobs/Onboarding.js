const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const { ApplicationHistory, historyAction } = require("./ApplicationHistory");

const onboardingStatus = {
  PENDING: "pending",
  IN_PROGRESS: "in_progress",
  COMPLETED: "completed",
  REJECTED: "rejected",
  DID_NOT_JOIN: "did_not_join",
  CANCELLED: "cancelled",
};

const EmploymentDetailSchema = new mongoose.Schema({
  startDate: { type: Date, required: true },
  endDate: { type: Date },
  employmentCategory: {
    type: String,
    enum: ["full_time", "part_time"],
    required: true,
  },
  employmentType: {
    type: String,
    enum: ["temporary", "contract", "regularized"],
    required: true,
  },
  designation: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Designation",
    required: true,
  },
  designationLevel: {
    type: Number,
    default: null,
  },
  remarks: { type: String, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "userModel" },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
});

const onboardingSchema = new Schema(
  {
    // Reference to Applicant
    applicantId: {
      type: Schema.Types.Mixed,
      required: true,
      validate: {
        validator: function (v) {
          return mongoose.Types.ObjectId.isValid(v) || typeof v === "string";
        },
        message: (props) => `${props.value} is not a valid applicant ID!`,
      },
    },

    // Basic Info (from Applicant)
    fullName: {
      type: String,
      required: [true, "Full name is required"],
      trim: true,
    },
    email: {
      type: String,
      required: [true, "Email is required"],
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, "Please enter a valid email address"],
    },
    officialEmail: {
      type: String,
      trim: true,
      lowercase: true,
      match: [/^\S+@\S+\.\S+$/, "Please enter a valid official email address"],
      default: null,
    },
    // employeeNumber: {
    //   type: String,
    //   unique: true,
    //   required: true,
    // },
    currentEmployment: {
      type: EmploymentDetailSchema,
      required: true,
    },
    phone: { type: String, required: true },
    address: { type: String, required: true },
    city: { type: String, required: true },
    position: { type: String, required: true },

    // Personal Details (for employee creation)
    dateOfBirth: { type: Date },
    gender: {
      type: String,
      enum: ["male", "female", "other", null],
      default: null,
    },
    personalEmail: { type: String },

    // Employment Details
    employeeNumber: { type: String },
    employmentCategory: {
      type: String,
      enum: ["full_time", "part_time", null],
      default: null,
    },
    employmentType: {
      type: String,
      enum: ["temporary", "contract", "regularized", null],
      default: null,
    },
    contractStartDate: { type: Date },
    contractEndDate: { type: Date },

    // Emergency Contact
    emergencyContact: {
      name: { type: String },
      relation: { type: String },
      phone: { type: String },
    },

    // Probation
    probation: {
      type: {
        type: String,
        enum: ["trial", "probation", null],
        default: null,
      },
      duration: { type: Number }, // in months
      startDate: { type: Date },
      endDate: { type: Date },
    },

    // Financial Details
    panNumber: { type: String },
    ssfNumber: { type: String },
    bankDetails: {
      bankName: String,
      accountNumber: String,
      branch: String,
      accountType: {
        type: String,
        enum: ["savings", "current", "salary", null],
        default: null,
      },
    },

    // Onboarding Details
    expectedJoiningDate: { type: Date, required: true },
    actualJoiningDate: { type: Date },
    project: {
      type: Schema.Types.ObjectId,
      ref: "Project",
    },
    designation: {
      type: Schema.Types.ObjectId,
      ref: "Designation",
    },
    designationLevel: {
      type: Number,
      default: null,
    },
    department: {
      type: Schema.Types.ObjectId,
      ref: "Department",
    },
    reportingManager: {
      type: Schema.Types.ObjectId,
      ref: "Employee",
    },

    // Status
    status: {
      type: String,
      enum: Object.values(onboardingStatus),
      default: onboardingStatus.PENDING,
    },
    notes: String,
    rejectionReason: {
      reason: String,
      rejectedBy: {
        type: Schema.Types.ObjectId,
        ref: "userModel",
      },
      rejectedAt: Date,
    },
    cancelledAt: Date,

    // System References
    employeeId: {
      type: Schema.Types.ObjectId,
      ref: "Employee",
    },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel",
      required: true,
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

// Index for faster lookups
onboardingSchema.index({ applicantId: 1, status: 1 });

// Add method to track changes
onboardingSchema.methods.trackChange = async function (
  userId,
  action,
  notes = ""
) {
  const history = new ApplicationHistory({
    applicantId: this.applicantId,
    onboardingId: this._id,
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

// Handle status changes
onboardingSchema.methods.updateStatus = async function (
  newStatus,
  user,
  notes = ""
) {
  const oldStatus = this.status;
  this.status = newStatus;

  // Handle specific status changes
  if (newStatus === onboardingStatus.REJECTED) {
    this.rejectionReason = {
      reason: notes,
      rejectedBy: user?._id || null,
      rejectedAt: new Date(),
    };
  } else if (newStatus === onboardingStatus.CANCELLED) {
    this.cancelledAt = new Date();
  }

  await this.save();

  // Log the status change
  await this.trackChange(user?._id || null, `status_changed_to_${newStatus}`, notes);

  return this;
};

// Track status changes for history
onboardingSchema.pre("save", function (next) {
  if (this.isModified("status")) {
    this._originalStatus = this._originalStatus || this.status;
  }
  next();
});

// Track all changes
onboardingSchema.methods.getChanges = function () {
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

// Helper method to generate employee data from onboarding
onboardingSchema.methods.toEmployeeData = function () {
  return {
    // Basic Info
    employeeName: this.fullName,
    email: this.officialEmail || this.email, // Use officialEmail if available, otherwise fallback to email
    personalEmail: this.personalEmail || this.email, // Use personalEmail if available, otherwise fallback to email
    mobileNumber: this.phone,
    dateOfBirth: this.dateOfBirth,
    gender: this.gender,

    // Employment Details
    employeeNumber: this.employeeNumber,
    designation: this.designation,
    department: this.department,
    reportingManager: this.reportingManager,
    project: this.project,
    dateOfJoining: this.actualJoiningDate || this.expectedJoiningDate,

    // Employment Type
    currentEmployment: {
      employmentCategory: this.employmentCategory,
      employmentType: this.employmentType,
      startDate: this.currentEmployment?.startDate,
      endDate: this.currentEmployment?.endDate,
      isCurrent: true,
    },

    // Financial Details
    payroll: {
      bankMeta: {
        name: this.bankDetails?.bankName,
        branch: this.bankDetails?.branch,
        account: this.bankDetails?.accountNumber,
        accountType: this.bankDetails?.accountType,
      },
      pan: this.panNumber,
      ssf: this.ssfNumber,
    },

    // Emergency Contact
    emergency: this.emergencyContact,

    // Probation
    probation: this.probation,

    // Status
    status: "active",
    onboardingStatus: "onboarded",
  };
};

const Onboarding = mongoose.model("Onboarding", onboardingSchema);
module.exports = {
  Onboarding,
  onboardingStatus,
  historyAction,
};
