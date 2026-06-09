const mongoose = require("mongoose");
const {
  EmploymentType,
  EmploymentCategory,
} = require("./EmployeeOfficialDetails");

const EventType = {
  // Employment Status Changes
  JOINED: "JOINED",
  REJOINED: "REJOINED",
  CONTRACT_EXTENDED: "CONTRACT_EXTENDED",
  PROMOTION: "PROMOTION",
  REGULARIZED: "REGULARIZED",
  TERMINATED: "TERMINATED",
  RESIGNED: "RESIGNED",

  // New: Recruitment/Onboarding Events
  JOB_APPLIED: "JOB_APPLIED",
  INTERVIEWED: "INTERVIEWED",
  ONBOARDED: "ONBOARDED",
  // Performance Management Events
  REVIEW_CREATED: "REVIEW_CREATED",

  // Project Related
  PROJECT_ONBOARDED: "PROJECT_ONBOARDED",
  PROJECT_TRANSFERRED: "PROJECT_TRANSFERRED",
  PROJECT_OFFBOARDED: "PROJECT_OFFBOARDED",

  // Status Changes
  PROBATION_STARTED: "PROBATION_STARTED",
  PROBATION_EXTENDED: "PROBATION_EXTENDED",
  PROBATION_COMPLETED: "PROBATION_COMPLETED",
  INTERN_STARTED: "INTERN_STARTED",
  INTERN_COMPLETED: "INTERN_COMPLETED",

  // Other Changes
  DEPARTMENT_CHANGED: "DEPARTMENT_CHANGED",
  DESIGNATION_CHANGED: "DESIGNATION_CHANGED",
  REPORTING_MANAGER_CHANGED: "REPORTING_MANAGER_CHANGED",
  EMPLOYMENT_TYPE_CHANGED: "EMPLOYMENT_TYPE_CHANGED",

  // Legacy Events (from eventEnums)
  NEW_JOINEE: "NEW_JOINEE",
  PROJECT_CHANGED: "PROJECT_CHANGED",
  POSITION_CHANGED: "POSITION_CHANGED",
  SUSPENDED: "SUSPENDED",

  // Basic Events
  CREATED: "created",
  UPDATED: "updated",
  DELETED: "deleted",
  STATUS_CHANGED: "status_changed",

  // Employment Events (lowercase versions)
  ONBOARDED_LC: "onboarded",
  OFFBOARDED: "offboarded",
  PROBATION_STARTED_LC: "probation_started",
  PROBATION_COMPLETED_LC: "probation_completed",
  PROMOTED_LC: "promoted",
  TRANSFERRED: "transferred",
  REHIRED: "rehired",

  // Personal Information Changes
  PERSONAL_INFO_UPDATED: "personal_info_updated",
  CONTACT_INFO_UPDATED: "contact_info_updated",
  EMERGENCY_CONTACT_UPDATED: "emergency_contact_updated",
  BANK_DETAILS_UPDATED: "bank_details_updated",
  OFFICIAL_DETAILS_UPDATED: "official_details_updated",

  // Assignment Changes (lowercase versions)
  PROJECT_CHANGED_LC: "project_changed",
  DEPARTMENT_CHANGED_LC: "department_changed",
  DESIGNATION_CHANGED_LC: "designation_changed",
  REPORTING_MANAGER_CHANGED_LC: "reporting_manager_changed",
  LOCATION_CHANGED: "location_changed",

  // Document Related
  DOCUMENT_UPLOADED: "document_uploaded",
  DOCUMENT_UPDATED: "document_updated",
  DOCUMENT_DELETED: "document_deleted",
  WELCOME_EMAIL_SENT: "welcome_email_sent",
  EMAIL_SENT: "email_sent",
  EMAIL_FAILED: "email_failed",
};

const EventCategory = {
  EMPLOYMENT: "employment",
  PROJECT: "project",
  STATUS: "status",
  OTHER: "other",
};

const getEventCategory = (eventType) => {
  if (
    [
      "JOINED",
      "REJOINED",
      "CONTRACT_EXTENDED",
      "PROMOTION",
      "REGULARIZED",
      "TERMINATED",
      "RESIGNED",
    ].includes(eventType)
  ) {
    return EventCategory.EMPLOYMENT;
  } else if (eventType.startsWith("PROJECT_")) {
    return EventCategory.PROJECT;
  } else if (
    eventType.startsWith("PROBATION_") ||
    eventType.startsWith("INTERN_")
  ) {
    return EventCategory.STATUS;
  }
  return EventCategory.OTHER;
};

// Possible employee statuses
const statusEnums = [
  "working",
  "resigned",
  "pending",
  "suspended",
  "terminated",
];

// Possible events that can occur for an employee
// Using Object.values(EventType) to ensure we have all event types from the EventType enum
const eventEnums = [
  // Include all values from EventType
  ...new Set([
    ...Object.values(EventType),
    // Legacy events for backward compatibility
    "NEW_JOINEE",
    "PROJECT_CHANGED",
    "POSITION_CHANGED",
    "DESIGNATION_CHANGED",
    "SUSPENDED",

    // New basic events
    "created",
    "updated",
    "deleted",
    "status_changed",

    // Employment events
    "onboarded",
    "offboarded",
    "probation_started",
    "probation_completed",
    "promoted",
    "transferred",
    "rehired",

    // Personal information changes
    "personal_info_updated",
    "contact_info_updated",
    "emergency_contact_updated",
    "bank_details_updated",
    "official_details_updated",

    // Assignment changes
    "project_changed",
    "department_changed",
    "designation_changed",
    "reporting_manager_changed",
    "location_changed",

    // Document related
    "document_uploaded",
    "document_updated",
    "document_deleted",
    "welcome_email_sent",
    "email_sent",
    "email_failed",
  ])
];

const EmployeeHistorySchema = new mongoose.Schema(
  {
    eventType: {
      type: String,
      enum: Object.values(EventType),
    },

    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
    },

    designation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Designation",
    },
    designationName: {
      type: String,
      enum: [...statusEnums, null],
    },

    remarks: String,
    effectiveDate: Date,

    // New fields
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },

    // Event details (new format)
    event: {
      type: String,
      required: false, // Make it optional to prevent failures
      default: "updated", // Default to generic update event
    },

    // Status before/after the event
    previousStatus: {
      type: String,
      enum: [...statusEnums, null],
    },
    newStatus: {
      type: String,
      enum: [...statusEnums, null],
    },

    // What changed (for updates)
    changedFields: [
      {
        field: String, // Name of the changed field
        oldValue: mongoose.Schema.Types.Mixed, // Old value
        newValue: mongoose.Schema.Types.Mixed, // New value
      },
    ],

    // Who performed the action (admin who made the change)
    actionBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    actionByName: {
      type: String,
    },

    // Additional context
    relatedTo: {
      type: mongoose.Schema.Types.ObjectId,
      refPath: "relatedToModel",
    },
    relatedToModel: {
      type: String,
      enum: ["Project", "Department", "Designation", "User", null],
    },

    // For document/attachment related events
    documentType: String,
    documentUrl: String,

    // Additional notes (maps to remarks in old schema)
    note: {
      type: String,
    },

    // IP address for audit trail
    ipAddress: String,

    // Email tracking
    mailDetails: {
      to: { type: [String], required: true },
      cc: [String],
      bcc: [String],
      subject: String,
      status: {
        type: String,
        enum: ["pending", "sent", "failed"],
        default: "pending",
      },
      sentAt: Date,
      error: String,
      template: String,
    },
    newDetails: {
      type: mongoose.Schema.Types.Mixed,
    },
    autoSummary: {
      type: String,
    },
    // References
    initiatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    approvedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    // Status tracking
    status: {
      type: String,
      enum: ["draft", "pending", "approved", "rejected", "completed"],
      default: "completed",
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    remarks: {
      type: String,
    },
    // Optional: Attachments (future-proof)
    attachments: [
      {
        filename: String,
        url: String,
        uploadedAt: Date,
        uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
      },
    ],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },

    toObject: { virtuals: true },
  }
);

// Indexes for faster querying
EmployeeHistorySchema.index({ employee: 1, event: 1 });
EmployeeHistorySchema.index({ event: 1, createdAt: -1 });
EmployeeHistorySchema.index({ "changedFields.field": 1 });

// Virtual for formatted date
EmployeeHistorySchema.virtual("formattedDate").get(function () {
  return this.createdAt
    ? this.createdAt.toLocaleString()
    : new Date().toLocaleString();
});

// Pre-save hook to handle both old and new schema formats
EmployeeHistorySchema.pre("save", async function (next) {
  try {
    // If no event is provided, set a default
    if (!this.event && !this.eventType) {
      this.event = "updated";
    }

    // Migrate old schema to new schema if needed
    if (this.eventType && !this.event) {
      // Map old eventType to new event
      const eventMap = {
        NEW_JOINEE: "onboarded",
        PROJECT_CHANGED: "project_changed",
        POSITION_CHANGED: "designation_changed",
        DESIGNATION_CHANGED: "designation_changed",
        RESIGNED: "resigned",
        REJOINED: "rehired",
        SUSPENDED: "suspended",
        TERMINATED: "terminated",
      };

      this.event = eventMap[this.eventType] || this.eventType.toLowerCase();

      // Map old fields to new structure
      if (this.employeeStatus) {
        this.newStatus = this.employeeStatus;
      }

      if (this.remarks) {
        this.note = this.remarks;
      }

      // Add changed fields for designation/project changes
      if (this.designation) {
        this.changedFields = this.changedFields || [];
        this.changedFields.push({
          field: "designation",
          newValue: this.designation,
        });
      }

      if (this.project) {
        this.changedFields = this.changedFields || [];
        this.changedFields.push({
          field: "project",
          newValue: this.project,
        });
      }
    }

    // If we have actionBy but no actionName, try to get the admin's name
    if (this.actionBy && !this.actionByName) {
      const user = await mongoose.model("userModel").findById(this.actionBy);
      if (user) {
        this.actionByName = user.userName || "System Admin";
      }
    }

    // Ensure actionByName is always set
    if (!this.actionByName) {
      this.actionByName = "System";
    }

    // Ensure we have a note
    if (!this.note && this.remarks) {
      this.note = this.remarks;
    } else if (!this.note) {
      this.note = `Event: ${this.event || this.eventType}`;
    }
  } catch (error) {
    console.error("Error in EmployeeHistory pre-save hook:", error);
    this.actionByName = this.actionByName || "System";
  }

  next();
});

const EmployeeHistoryModel = mongoose.model(
  "EmployeeHistory",
  EmployeeHistorySchema
);

module.exports = {
  EmployeeHistoryModel,
  EmployeeHistory: EmployeeHistoryModel, // Add alias for backward compatibility
  EventType,
  EventCategory,
  eventEnums,
  statusEnums,
};
