const mongoose = require("mongoose");
const { eventEnums, statusEnums } = require("./EmployeeHistory");
const _ = require("lodash");

// Enums for official details
const employmentCategoryEnums = ["full_time", "part_time"];
const employmentTypeEnums = ["temporary", "contract", "regularized"];
const officialDetailRemarks = [
  "joined",
  "contract_extended",
  "promotion",
  "other",
];

const ONBOARD_STATUS = {
  PENDING: "pending",
  REJECTED: "rejected",
  ONBOARDED: "onboarded",
};

const EmergencySchema = new mongoose.Schema({
  name: {
    type: String,
  },
  contact: {
    type: String,
  },
  relation: {
    type: String,
  },
});

const ProbationSchema = new mongoose.Schema({
  type: {
    type: String,
  },
  count: {
    type: String,
  },
});

const BankSchema = new mongoose.Schema({
  name: {
    type: String,
    sparse: true,
  },
  branch: {
    type: String,
    sparse: true,
  },
  account: {
    type: String,
    sparse: true,
  },
});

const PayrollSchema = new mongoose.Schema({
  bankMeta: BankSchema,
  ssf: {
    type: String,
    sparse: true,
  },
  pan: {
    type: String,
    sparse: true,
  },
});

const { ensureEnglishDate } = require("../../Utils/dateUtils");

const EmploymentDetailSchema = new mongoose.Schema({
  startDate: { type: Date, required: true },
  endDate: { type: Date },
  employmentCategory: {
    type: String,
    enum: employmentCategoryEnums,
    required: true,
  },
  employmentType: { type: String, enum: employmentTypeEnums, required: true },
  designation: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Designation",
    required: true,
  },
  remarks: { type: String, required: true },
  createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
  isCurrent: { type: Boolean, default: false },
});

EmploymentDetailSchema.pre("save", function (next) {
  if (this.isModified("startDate")) {
    this.startDate = ensureEnglishDate(this.startDate);
  }
  if (this.isModified("endDate")) {
    this.endDate = ensureEnglishDate(this.endDate);
  }
  next();
});


const EmployeeSchema = new mongoose.Schema(
  {
    // Reference to the original applicant
    applicantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Applicant',
      index: true
    },
    employeeNumber: {
      type: Number,
      unique: true,
      required: true,
    },
    currentEmployment: {
      type: EmploymentDetailSchema,
      default: null,
    },
    employmentHistory: [
      {
        type: EmploymentDetailSchema,
        default: [],
      },
    ],
    employeeName: {
      type: String,
    },
    dob: {
      type: String,
    },
    gender: {
      type: String,
      enum: ["male", "female", "other"],
    },
    mobileNumber: {
      type: Number,
    },
    email: {
      type: String,
      required: true,
      unique: true,
    },
    personalEmail: {
      type: String,
    },
    designation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Designation",
    },
    designationLevel: {
      type: Number,
      min: 1,
      max: 4,
      default: null,
      validate: {
        validator: async function (value) {
          // If level is null/undefined, it's always valid (clearing or no level)
          if (value === null || value === undefined) return true;

          let designationId;
          // In Mongoose update validators, 'this' refers to the Query object
          if (this.constructor.name === 'Query') {
            const update = this.getUpdate();
            const set = (update.$set || update || {});
            designationId = set.designation;

            // If designation is not in the update body, fetch it from the existing document
            if (!designationId) {
              const doc = await this.model.findOne(this.getQuery()).select('designation');
              designationId = doc ? doc.designation : null;
            }
          } else {
            // For .save() or .create(), 'this' is the document
            designationId = this.designation;
          }

          // If a level is provided but no designation can be found, it's invalid
          if (!designationId) return false;

          try {
            const Designation = mongoose.model('Designation');
            const des = await Designation.findById(designationId);

            if (!des) return false;

            // If it's a single-level designation, it should not have a level
            if (des.type === 'single') return false;

            // If it's multi-level, check if the provided level exists in its levels array
            if (des.type === 'multi' && des.levels) {
              return des.levels.some(l => l.level === value);
            }

            return false;
          } catch (err) {
            // In case of error (like model not registered yet), allow for now to prevent crash
            // but log it for debugging
            console.error('Designation level validation error:', err);
            return true;
          }
        },
        message: "Invalid designation level for the assigned designation type"
      }
    },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
    },
    dateOfJoining: {
      type: String,
    },
    dateOfResignation: {
      type: String,
    },
    reportingManager: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },
    probation: {
      type: ProbationSchema,
    },
    confirmationDate: {
      type: String,
    },
    status: {
      enum: statusEnums,
      type: String,
      default: "pending",
    },
    emergency: {
      type: EmergencySchema,
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
    },
    post: {
      type: String,
    },
    payroll: PayrollSchema,
    attendanceRecords: [
      { type: mongoose.Types.ObjectId, ref: "attendancerecords" },
    ],
    // References to related collections
    employmentHistory: [
      { type: mongoose.Schema.Types.ObjectId, ref: "EmployeeHistory" },
    ],
    projectAssignments: [
      { type: mongoose.Schema.Types.ObjectId, ref: "ProjectAssignment" },
    ],
    performanceReviews: [
      { type: mongoose.Schema.Types.ObjectId, ref: "PerformanceReview" },
    ],
    onboardingStatus: {
      type: String,
      enum: [
        ONBOARD_STATUS.PENDING,
        ONBOARD_STATUS.REJECTED,
        ONBOARD_STATUS.ONBOARDED,
      ],
      default: ONBOARD_STATUS.PENDING,
    },
    // Current official details
    employmentCategory: {
      type: String,
      enum: employmentCategoryEnums,
    },
    employmentType: {
      type: String,
      enum: employmentTypeEnums,
    },
    contractStartDate: Date,
    contractEndDate: {
      type: Date,
      required: function () {
        return this.employmentType === "contract";
      },
    },
    // References to official details history entries
    officialDetailsHistory: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "EmployeeHistory",
      },
    ],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

EmployeeSchema.pre("save", function (next) {
  if (this.isModified("contractStartDate")) {
    this.contractStartDate = ensureEnglishDate(this.contractStartDate);
  }
  if (this.isModified("contractEndDate")) {
    this.contractEndDate = ensureEnglishDate(this.contractEndDate);
  }
  next();
});

EmployeeSchema.pre("findOneAndUpdate", function (next) {
  const update = this.getUpdate();
  if (update.contractStartDate) {
    update.contractStartDate = ensureEnglishDate(update.contractStartDate);
  }
  if (update.contractEndDate) {
    update.contractEndDate = ensureEnglishDate(update.contractEndDate);
  }
  next();
});


const updatedEmployeeSchema = new mongoose.Schema({
  employeeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Employee",
    required: true,
  },
  updatedFields: {
    type: Object,
    required: true,
  },
  status: {
    type: String,
    enum: ["accepted", "rejected", "pending"],
    required: true,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
  isReadByUser: {
    type: Boolean,
    default: false,
  },
});

module.exports = {
  // Add history tracking to the Employee model
  Employee: (() => {
    // Add history array to the schema
    EmployeeSchema.add({
      history: [
        {
          type: mongoose.Schema.Types.ObjectId,
          ref: "EmployeeHistory",
        },
      ],
    });

    // Helper function to track changes
    const trackChanges = async function (employee, action, changedFields = []) {
      try {
        const EmployeeHistory = mongoose.model("EmployeeHistory");

        const historyEntry = new EmployeeHistory({
          employee: employee._id,
          event: action,
          actionBy: employee._updatedBy || employee._createdBy || employee._id,
          // actionByName: employee._updatedByName || employee._createdByName || 'System',
          previousStatus: employee._originalDoc
            ? employee._originalDoc.status
            : null,
          newStatus: employee.status,
          changedFields,
          note: `Employee ${action} by ${employee._updatedByName || "System"}`,
          ipAddress: employee._ipAddress || null,
        });

        await historyEntry.save();

        // Add history entry to the employee
        employee.history.push(historyEntry._id);

        // Clear the original doc after tracking changes
        delete employee._originalDoc;
      } catch (error) {
        console.error("Error tracking employee changes:", error);
      }
    };

    // Pre-save hook to track changes
    EmployeeSchema.pre("save", async function (next) {
      try {
        if (this.isNew) {
          // For new documents
          await trackChanges(this, "created");
        } else if (this.isModified()) {
          // For updates, track changed fields
          const originalDoc = await this.constructor.findById(this._id).lean();
          if (originalDoc) {
            this._originalDoc = originalDoc;

            const changedFields = [];
            const modifiedPaths = this.modifiedPaths();

            for (const path of modifiedPaths) {
              // Skip internal fields and history
              if (
                path.startsWith("_") ||
                path === "history" ||
                path === "updatedAt"
              )
                continue;

              changedFields.push({
                field: path,
                oldValue: _.get(originalDoc, path, null),
                newValue: this[path],
              });
            }

            if (changedFields.length > 0) {
              await trackChanges(this, "updated", changedFields);
            }
          }
        }
      } catch (error) {
        console.error("Error in pre-save hook:", error);
      }
      next();
    });

    // Pre-remove hook to track deletions
    EmployeeSchema.pre("remove", async function (next) {
      try {
        await trackChanges(this, "deleted");
      } catch (error) {
        console.error("Error in pre-remove hook:", error);
      }
      next();
    });

    // Static method to log custom events
    EmployeeSchema.statics.logEvent = async function (employeeId, eventData) {
      try {
        const employee = await this.findById(employeeId);
        if (!employee) throw new Error("Employee not found");

        const EmployeeHistory = mongoose.model("EmployeeHistory");
        const historyEntry = new EmployeeHistory({
          employee: employee._id,
          event: eventData.event,
          actionBy: eventData.actionBy || employee._id,
          actionByName: eventData.actionByName || "System",
          previousStatus: eventData.previousStatus || employee.status,
          newStatus: eventData.newStatus || employee.status,
          changedFields: eventData.changedFields || [],
          note: eventData.note || `Event: ${eventData.event}`,
          ipAddress: eventData.ipAddress || null,
          relatedTo: eventData.relatedTo || null,
          relatedToModel: eventData.relatedToModel || null,
          documentType: eventData.documentType,
          documentUrl: eventData.documentUrl,
          mailDetails: eventData.mailDetails,
          referenceId: eventData.referenceId,
          referenceType: eventData.referenceType,
        });

        await historyEntry.save();
        employee.history.push(historyEntry._id);
        await employee.save();

        return historyEntry;
      } catch (error) {
        console.error("Error logging event:", error);
        throw error;
      }
    };

    // Create the model
    return mongoose.models.Employee || mongoose.model("Employee", EmployeeSchema);
  })(),

  UpdatedEmployee: mongoose.models.UpdatepersonalInfoRequest || mongoose.model(
    "UpdatepersonalInfoRequest",
    updatedEmployeeSchema
  ),
};
