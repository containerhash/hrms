const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const leaveBalanceSchema = new Schema(
  {
    employeeId: {
      type: Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    employeeName: String,
    employeeNumber: String,
    year: {
      type: Number, // BS Year (e.g., 2081)
      required: true,
    },
    leaveType: {
      type: String,
      enum: ["annual", "sick"],
      required: true,
    },
    openingBalance: {
      type: Number,
      default: 0,
      description: "Carryforward from previous year (capped)",
    },
    allocationTotal: {
      type: Number,
      default: 0,
      description: "Total days assigned for the year (e.g., 18 or 12)",
    },
    usedTotal: {
      type: Number,
      default: 0,
      description: "Total approved leaves taken in this year",
    },
    remainingTotal: {
      type: Number,
      default: 0,
      description: "openingBalance + allocationTotal - usedTotal",
    },
    excessEarned: {
      type: Number,
      default: 0,
      description: "Excess days exceeding carryforward limit (90/45) at year-end",
    },
    accruedMonthly: {
      type: Number,
      default: 0,
      description: "Proportionate leave earned till current month",
    },
  },
  {
    timestamps: true,
  }
);

// Index for quick lookup
leaveBalanceSchema.index({ employeeId: 1, year: 1, leaveType: 1 }, { unique: true });

const LeaveBalance = mongoose.model("LeaveBalance", leaveBalanceSchema);
module.exports = LeaveBalance;
