const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const requestedLeaveTo = new mongoose.Schema({
  employeeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Employee",
  },
});

const { ensureEnglishDate } = require("../../Utils/dateUtils");

const leaveSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    leaveTypeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "leaveType",
      required: true,
    },
    requestedDate: { type: Date, default: Date.now },
    requestedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    reason: { type: String, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ["pending", "rejected", "approved", "cancelled"],
      default: "pending",
    },

    appliedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },

    validatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },
    validatedDate: { type: Date },
    note: { type: String },
    totalLeaveDays: {
      type: Number,
      default: 0,
    },
    isHalfLeave: {
      type: Boolean,
      default: false,
    },
    halfDayPeriod: {
      type: String,
      enum: ["first_half", "second_half", null],
      default: null,
    },
    isNegativeBalance: {
      type: Boolean,
      default: false,
    },
    isWeekendBridge: {
      type: Boolean,
      default: false,
    },
    parentLeaveId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "leaves",
      default: null,
    },
    annualLeaveDeficit: {
      type: Number,
      default: 0,
    },
    isReadByUser: {
      type: Boolean,
      default: false,
    },
  },
  {
    timestamps: true,
  }
);

leaveSchema.pre("save", function (next) {
  if (this.isModified("startDate")) {
    this.startDate = ensureEnglishDate(this.startDate);
  }
  if (this.isModified("endDate")) {
    this.endDate = ensureEnglishDate(this.endDate);
  }
  next();
});

leaveSchema.pre("findOneAndUpdate", function (next) {
  const update = this.getUpdate();
  if (update.startDate) {
    update.startDate = ensureEnglishDate(update.startDate);
  }
  if (update.endDate) {
    update.endDate = ensureEnglishDate(update.endDate);
  }
  next();
});

const leaveRepository = mongoose.model("leaves", leaveSchema);
module.exports = leaveRepository;
