const { Schema, default: mongoose } = require("mongoose");

const employeeAssetAuditHistorySchema = new Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },
    assetId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Asset",
    },
    assetTagId: {
      type: String,
    },
    description: {
      type: String,
    },
    status: {
      type: String,
      enum: ["assigned", "damaged", "returned"],
    },
    cost: {
      type: Number,
    },
    checkOutDate: {
      type: Date,
      default: "",
    },
    dueDate: {
      type: Date,
      default: "",
    },
    checkInDate: {
      type: Date,
      default: "",
    },
    damagedDate: {
      type: Date,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const EmployeeAssetAuditHistory = mongoose.model(
  "emp_asset_report",
  employeeAssetAuditHistorySchema
);

module.exports = EmployeeAssetAuditHistory;
