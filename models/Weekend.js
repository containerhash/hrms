const mongoose = require("mongoose");

const weekendSchema = new mongoose.Schema(
  {
    shiftId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "shiftModel",
      required: true,
    },
    isRecurring: {
      type: Boolean,
      default: true,
    },
    month: Number,
    year: Number,
    selectedDays: mongoose.Schema.Types.Mixed,
    dates: [Date],
    notes: {
      type: String,
      default: "",
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  {
    timestamps: true,
  }
);

weekendSchema.index({ shiftId: 1, isActive: 1 });
weekendSchema.index({ dates: 1 });

weekendSchema.pre("save", function (next) {
  if (!this.isRecurring && Array.isArray(this.selectedDays)) {
    this.dates = this.selectedDays.map((dateStr) => new Date(dateStr));
  }
  next();
});

weekendSchema.statics.isWeekendForShift = async function (
  shiftId,
  date = new Date()
) {
  const targetDate = new Date(date);
  const dateStr = targetDate.toISOString().split("T")[0];
  const dayOfWeek = targetDate.getDay();
  const weekOfMonth = Math.floor((targetDate.getDate() - 1) / 7);

  const nonRecurringWeekend = await this.findOne({
    shiftId,
    isActive: true,
    isRecurring: false,
    dates: {
      $elemMatch: {
        $gte: new Date(dateStr + "T00:00:00.000Z"),
        $lt: new Date(dateStr + "T23:59:59.999Z"),
      },
    },
  });

  if (nonRecurringWeekend) return true;

  const recurringWeekend = await this.findOne({
    shiftId,
    isActive: true,
    isRecurring: true,
  });

  if (recurringWeekend?.selectedDays?.[weekOfMonth]?.includes(dayOfWeek)) {
    return true;
  }

  const shift = await mongoose
    .model("shiftModel")
    .findById(shiftId)
    .select("workingDay")
    .lean();

  if (shift?.workingDay) {
    const weekdays = [
      "Sunday",
      "Monday",
      "Tuesday",
      "Wednesday",
      "Thursday",
      "Friday",
      "Saturday",
    ];
    const currentDay = weekdays[dayOfWeek];
    return !shift.workingDay.includes(currentDay);
  }

  return false;
};

weekendSchema.statics.getWeekendConfig = async function (shiftId) {
  return this.findOne({ shiftId, isActive: true });
};

weekendSchema.statics.getShiftsWithWeekend = async function (
  date = new Date()
) {
  const targetDate = new Date(date);
  const dayOfWeek = targetDate.getDay();
  const weekOfMonth = Math.floor((targetDate.getDate() - 1) / 7);

  const configs = await this.find({
    isActive: true,
    isRecurring: true,
  });

  return configs
    .filter((config) => config.selectedDays?.[weekOfMonth]?.includes(dayOfWeek))
    .map((config) => config.shiftId);
};

module.exports = mongoose.model("Weekend", weekendSchema);
