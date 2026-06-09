const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const AssignedKpiSchema = new Schema(
  {
    id: {
      type: String,
      required: false,
    },
    title: {
      type: String,
      required: false,
    },
    description: {
      type: String,
      required: false,
    },
    ratingType: {
      type: String,
      required: false,
      enum: ["numeric", "rating"],
      default: "numeric",
    },
    // Numeric KPI fields
    targetNumber: {
      type: Number,
      required: function () {
        return this.ratingType === "numeric";
      },
    },
    achievedNumber: {
      type: Number,
      default: 0,
      required: function () {
        return this.ratingType === "numeric";
      },
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
      required: function () {
        return this.ratingType === "numeric";
      },
    },
    measureUnit: {
      type: String,
      required: false,
    },
    // Rating KPI fields
    targetRating: {
      type: Number,
      required: function () {
        return this.ratingType === "rating";
      },
      min: 0,
      max: 5,
    },
    currentRating: {
      type: Number,
      required: false, // Made optional for initial assignment
      min: 0,
      max: 5,
      default: 0, // Default to 0 when not provided
    },
    allowDecimal: {
      type: Boolean,
      required: false, // Made optional for initial assignment
      default: false,
    },
    isCustom: {
      type: Boolean,
      required: false,
      default: false,
    },
  },
  {
    // Add custom validation to ensure rating KPIs don't have progress/achievedNumber
    validate: {
      validator: function (v) {
        if (v.ratingType === "rating") {
          // For rating KPIs, ensure no progress or achievedNumber
          return v.progress === undefined && v.achievedNumber === undefined;
        }
        if (v.ratingType === "numeric") {
          // For numeric KPIs, ensure no rating fields
          return (
            v.currentRating === undefined &&
            v.targetRating === undefined &&
            v.allowDecimal === undefined
          );
        }
        return true;
      },
      message: "Invalid KPI fields for rating type",
    },
  }
);

// Separate schemas for KPIs in progress history and pending approvals
const ProgressHistoryKpiSchema = new Schema({
  id: {
    type: String,
    required: false,
  },
  title: {
    type: String,
    required: false,
  },
  ratingType: {
    type: String,
    required: false,
    enum: ["numeric", "rating"],
    default: "numeric",
  },
  // Numeric KPI fields
  targetNumber: {
    type: Number,
    required: function () {
      return this.ratingType === "numeric";
    },
  },
  achievedNumber: {
    type: Number,
    default: 0,
    required: function () {
      return this.ratingType === "numeric";
    },
  },
  progress: {
    type: Number,
    default: 0,
    min: 0,
    max: 100,
    required: function () {
      return this.ratingType === "numeric";
    },
  },
  measureUnit: {
    type: String,
    required: false,
  },
  // Rating KPI fields (no progress, only ratings)
  targetRating: {
    type: Number,
    required: function () {
      return this.ratingType === "rating";
    },
    min: 0,
    max: 5,
  },
  currentRating: {
    type: Number,
    required: function () {
      return this.ratingType === "rating";
    },
    min: 0,
    max: 5,
  },
  allowDecimal: {
    type: Boolean,
    required: function () {
      return this.ratingType === "rating";
    },
    default: false,
  },
});

const PendingApprovalKpiSchema = new Schema(
  {
    id: {
      type: String,
      required: false,
    },
    title: {
      type: String,
      required: false,
    },
    ratingType: {
      type: String,
      required: false,
      enum: ["numeric", "rating"],
      default: "numeric",
    },
    // Numeric KPI fields
    targetNumber: {
      type: Number,
      required: function () {
        return this.ratingType === "numeric";
      },
    },
    achievedNumber: {
      type: Number,
      default: 0,
      required: function () {
        return this.ratingType === "numeric";
      },
    },
    progress: {
      type: Number,
      default: 0,
      min: 0,
      max: 100,
      required: function () {
        return this.ratingType === "numeric";
      },
    },
    measureUnit: {
      type: String,
      required: false,
    },
    // Rating KPI fields (no progress, no achievedNumber, only ratings)
    targetRating: {
      type: Number,
      required: function () {
        return this.ratingType === "rating";
      },
      min: 0,
      max: 5,
    },
    currentRating: {
      type: Number,
      required: function () {
        return this.ratingType === "rating";
      },
      min: 0,
      max: 5,
    },
    allowDecimal: {
      type: Boolean,
      required: function () {
        return this.ratingType === "rating";
      },
      default: false,
    },
  },
  {
    // Add custom validation to ensure rating KPIs don't have progress/achievedNumber
    validate: {
      validator: function (v) {
        if (v.ratingType === "rating") {
          // For rating KPIs, ensure no progress or achievedNumber
          return v.progress === undefined && v.achievedNumber === undefined;
        }
        if (v.ratingType === "numeric") {
          // For numeric KPIs, ensure no rating fields
          return (
            v.currentRating === undefined &&
            v.targetRating === undefined &&
            v.allowDecimal === undefined
          );
        }
        return true;
      },
      message: "Invalid KPI fields for rating type",
    },
  }
);

const ProgressHistorySchema = new Schema({
  updatedAt: {
    type: Date,
    default: Date.now,
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Employee",
    required: false,
  },
  kpis: [ProgressHistoryKpiSchema],
});

const PendingApprovalSchema = new Schema({
  status: {
    type: Number,
    required: true,
  },
  requestedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Employee",
    required: true,
  },
  requestedAt: {
    type: Date,
    default: Date.now,
  },
  approvedAt: {
    type: Date,
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Employee",
  },
  rejectionReason: {
    type: String,
  },
  approvalStatus: {
    type: String,
    enum: ["pending", "approved", "rejected"],
    default: "pending",
  },
  kpis: [PendingApprovalKpiSchema],
});

const AssignedObjectiveSchema = new Schema(
  {
    // Reference to the template this was created from
    templateId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ObjectiveTemplate",
      required: true,
    },

    // Assignment-specific fields
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },

    // Objective details (copied from template at time of assignment)
    name: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
    category: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "ObjectiveCategory",
      required: true,
    },

    // Assignment-specific configurable fields
    priority: {
      type: String,
      required: true,
      enum: ["Low", "Normal", "Medium", "High"],
    },
    dueDate: {
      type: Date,
      required: true,
    },

    // KPIs (can be customized from template)
    kpis: [AssignedKpiSchema],

    // Progress tracking
    progressHistory: [ProgressHistorySchema],
    pendingApprovals: [PendingApprovalSchema],

    // Current status
    status: {
      type: Number,
      required: false,
      default: 0,
    },
    completionDate: {
      type: Date,
    },

    // Assignment metadata
    assignedAt: {
      type: Date,
      default: Date.now,
    },
    lastProgressUpdate: {
      type: Date,
    },

    // Review cycle tracking
    reviewCycle: {
      cycleId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "ReviewCycle",
      },
      cycleOrder: {
        type: Number,
      },
    },
  },
  { timestamps: true }
);

// Indexes for better query performance
AssignedObjectiveSchema.index({ assignedTo: 1, status: 1 });
AssignedObjectiveSchema.index({ assignedBy: 1 });
AssignedObjectiveSchema.index({ templateId: 1 });
AssignedObjectiveSchema.index({ dueDate: 1 });
AssignedObjectiveSchema.index({
  "reviewCycle.cycleId": 1,
  "reviewCycle.cycleOrder": 1,
});
AssignedObjectiveSchema.index({
  status: 1,
  "pendingApprovals.approvalStatus": 1,
});

const AssignedObjective = mongoose.model(
  "AssignedObjective",
  AssignedObjectiveSchema
);
module.exports = { AssignedObjective };
