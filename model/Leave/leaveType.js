const mongoose = require("mongoose");

const previousYearAccumulatedLeaveSchema = new mongoose.Schema({
  year: {
    type: Number,
    required: true,
  },
  days: {
    type: Number,
    required: true,
  },
});

const { ensureEnglishDate } = require("../../Utils/dateUtils");

const assignLeaveSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },

    allowedLeave: {
      type: Number,
      default: function () {
        return this.parent().leaveUnit || 0;
      },
    },

    remainingLeave: {
      type: Number,
    },
    extraUnusedLeave: {
      type: Number,
      default: 0
    },

    effectiveDate: {
      type: Date,
      required: false,
    },
    previousYearAccumulatedLeave: [previousYearAccumulatedLeaveSchema],
  },

  {
    timestamps: true,
  }
);

assignLeaveSchema.pre("save", function (next) {
  if (this.isModified("effectiveDate")) {
    this.effectiveDate = ensureEnglishDate(this.effectiveDate);
  }
  next();
});

const leaveType = new mongoose.Schema(
  {
    name: { type: String, required: true },
    maximumUnitAllowed: { type: Number, required: true },
    description: { type: String },
    unit: { type: String, required: true },
    leaveUnit: { type: Number, required: true },
    accumulated: { type: Boolean, default: false },
    proportionate: { type: Boolean, default: false },
    applicableTo: [assignLeaveSchema],
    isActive: { type: Boolean, default: 1 },
    isDeleted: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);
const leaveTypeRepository = mongoose.model("leaveType", leaveType);
module.exports = leaveTypeRepository;
