const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const ProgressHistorySchema = new Schema({
  progress: {
    type: Number,
    required: true,
  },
  milestone: {
    type: String,
    required: false,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Employee",
    required: false,
  },
  kpis: [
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
      targetNumber: {
        type: Number,
        required: false,
      },
      measureUnit: {
        type: String,
        required: false,
      },
      isCustom: {
        type: Boolean,
        required: false,
        default: false,
      },
    },
  ],
});



const KpiSchema = new Schema({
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
  targetNumber: {
    type: Number,
    required: false,
  },
  measureUnit: {
    type: String,
    required: false,
  },
  isCustom: {
    type: Boolean,
    required: false,
    default: false,
  },
});

const PendingApprovalSchema = new Schema({
  progress: {
    type: Number,
    required: true,
  },
  status: {
    type: Number,
    required: true,
  },
  milestone: {
    type: String,
    required: false,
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
  kpis: [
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
      targetNumber: {
        type: Number,
        required: false,
      },
      measureUnit: {
        type: String,
        required: false,
      },
      isCustom: {
        type: Boolean,
        required: false,
        default: false,
      },
    },
  ],
});

const ObjectiveSchema = new Schema(
  {
    name: {
      type: String,
      required: true,
    },
    dueDate: {
      type: Date,
      required: false,
    },
    category: {
      type: [mongoose.Schema.Types.ObjectId],
      ref: "ObjectiveCategory",
      required: true,
    },
    priority: {
      type: String,
      required: false,
    },
    description: {
      type: String,
      required: true,
    },


    kpis: [KpiSchema],

    progressHistory: [ProgressHistorySchema],

    pendingApprovals: [PendingApprovalSchema],

    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: false,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    status: {
      type: Number,
      required: false,
      default: 0,
    },
  },
  { timestamps: true }
);

const Objective = mongoose.model("Objective", ObjectiveSchema);
module.exports = { Objective };
