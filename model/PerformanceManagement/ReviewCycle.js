const mongoose = require("mongoose");

const Schema = mongoose.Schema;

// Function to generate English calendar quarters for a given year with custom start date
function generateEnglishQuarters(year, startDate) {
  const quarters = [];
  const start = new Date(startDate);

  // Calculate quarters based on custom start date
  // Each quarter is 3 months from the start date
  for (let i = 0; i < 4; i++) {
    const quarterStartDate = new Date(start);
    quarterStartDate.setMonth(start.getMonth() + (i * 3));

    const quarterEndDate = new Date(start);
    quarterEndDate.setMonth(start.getMonth() + ((i + 1) * 3));
    quarterEndDate.setDate(quarterEndDate.getDate() - 1); // Last day of the quarter

    // Deadline is same as cycle end date (no buffer)
    const deadline = new Date(quarterEndDate);

    quarters.push({
      name: `Q${i + 1}`,
      year: year,
      quarter: `Q${i + 1}`,
      startDate: quarterStartDate,
      endDate: quarterEndDate,
      deadline: deadline,
      isActive: false,
      isCompleted: false,
      order: i + 1,
    });
  }

  return quarters;
}

// Function to generate English calendar half-yearly periods with custom start date
function generateEnglishHalfYearly(year, startDate) {
  const periods = [];
  const start = new Date(startDate);

  // Calculate half-yearly periods based on custom start date
  // Each period is 6 months from the start date
  for (let i = 0; i < 2; i++) {
    const periodStartDate = new Date(start);
    periodStartDate.setMonth(start.getMonth() + (i * 6));

    const periodEndDate = new Date(start);
    periodEndDate.setMonth(start.getMonth() + ((i + 1) * 6));
    periodEndDate.setDate(periodEndDate.getDate() - 1); // Last day of the period

    // Deadline is same as cycle end date (no buffer)
    const deadline = new Date(periodEndDate);

    periods.push({
      name: i === 0 ? "First Half" : "Second Half",
      year: year,
      period: i === 0 ? "First Half" : "Second Half",
      startDate: periodStartDate,
      endDate: periodEndDate,
      deadline: deadline,
      isActive: false,
      isCompleted: false,
      order: i + 1,
    });
  }

  return periods;
}

// Function to generate English calendar yearly periods with custom start date
function generateEnglishYearly(year, startDate) {
  const start = new Date(startDate);
  const end = new Date(start);
  end.setFullYear(end.getFullYear() + 1);
  end.setDate(end.getDate() - 1); // Last day before next year start

  // Deadline is same as cycle end date (no buffer)
  const deadline = new Date(end);

  return [
    {
      name: "Annual",
      year: year,
      startDate: start,
      endDate: end,
      deadline: deadline,
      isActive: false,
      isCompleted: false,
      order: 1,
    },
  ];
}

const ReviewCycleSchema = new Schema(
  {
    name: { type: String, required: true },
    frequency: {
      type: String,
      required: true,
      enum: ["Quarterly", "Biannual", "Annual"],
      default: "Quarterly",
    },
    year: { type: Number, required: true },
    cycleStartDate: { type: Date, required: true }, // Custom start date for cycle calculation
    cycles: [
      {
        name: { type: String, required: true },
        year: { type: Number, required: true },
        quarter: { type: String }, // For quarterly: Q1, Q2, Q3, Q4
        period: { type: String }, // For biannual: H1, H2
        startDate: { type: Date, required: true },
        endDate: { type: Date, required: true },
        deadline: { type: Date, required: true }, // Auto-calculated deadline
        isActive: { type: Boolean, default: false },
        isCompleted: { type: Boolean, default: false },
        order: { type: Number, required: true },
        autoReminder: {
          value: { type: Number, default: 7 },
          unit: { type: String, default: "Days" },
        },
      },
    ],
    isActive: { type: Boolean, default: true },
    createdBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel",
      required: true,
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: "userModel" },
  },
  {
    timestamps: true,
    collection: "review_cycles",
  }
);

// Static method to generate review cycles for a year with custom start date
ReviewCycleSchema.statics.generateCyclesForYear = async function (
  year,
  frequency,
  userId,
  cycleStartDate
) {
  let cycles = [];

  switch (frequency) {
    case "Quarterly":
      cycles = generateEnglishQuarters(year, cycleStartDate);
      break;
    case "Biannual":
      cycles = generateEnglishHalfYearly(year, cycleStartDate);
      break;
    case "Annual":
      cycles = generateEnglishYearly(year, cycleStartDate);
      break;
  }

  const reviewCycle = new this({
    name: `${year} ${frequency} Review Cycles`,
    frequency: frequency,
    year: year,
    cycleStartDate: cycleStartDate,
    cycles: cycles,
    createdBy: userId,
    updatedBy: userId,
  });

  return await reviewCycle.save();
};

// Static method to get current active cycle
ReviewCycleSchema.statics.getCurrentActiveCycle = async function () {
  const now = new Date();

  const activeCycle = await this.findOne({
    isActive: true,
    "cycles.isActive": true,
    "cycles.startDate": { $lte: now },
    "cycles.endDate": { $gte: now },
  });

  return activeCycle;
};

// Static method to get all cycles for dropdown
ReviewCycleSchema.statics.getAllCyclesForDropdown = async function () {
  const cycles = await this.find({ isActive: true })
    .select(
      "name frequency year cycles.name cycles.isActive cycles.isCompleted cycles.order cycles.startDate cycles.endDate cycles.deadline"
    )
    .sort({ year: -1, "cycles.order": 1 });

  const dropdownOptions = [];

  cycles.forEach((cycle) => {
    cycle.cycles.forEach((subCycle) => {
      dropdownOptions.push({
        label: `${cycle.name} - ${subCycle.name}`,
        value: `${cycle._id}_${subCycle.order}`,
        year: cycle.year,
        frequency: cycle.frequency,
        cycleName: subCycle.name,
        isActive: subCycle.isActive,
        isCompleted: subCycle.isCompleted,
        startDate: subCycle.startDate,
        endDate: subCycle.endDate,
        deadline: subCycle.deadline,
      });
    });
  });

  return dropdownOptions;
};

// Instance method to activate a specific cycle
ReviewCycleSchema.methods.activateCycle = async function (cycleOrder, userId) {
  // Deactivate all cycles first
  this.cycles.forEach((cycle) => {
    cycle.isActive = false;
  });

  // Activate the specified cycle
  const targetCycle = this.cycles.find((cycle) => cycle.order === cycleOrder);
  if (targetCycle) {
    targetCycle.isActive = true;
    targetCycle.isCompleted = false;
    this.updatedBy = userId;
    await this.save();
    return targetCycle;
  }

  throw new Error("Cycle not found");
};

// Instance method to complete a cycle
ReviewCycleSchema.methods.completeCycle = async function (cycleOrder, userId) {
  const targetCycle = this.cycles.find((cycle) => cycle.order === cycleOrder);
  if (targetCycle) {
    targetCycle.isCompleted = true;
    targetCycle.isActive = false;
    this.updatedBy = userId;
    await this.save();
    return targetCycle;
  }

  throw new Error("Cycle not found");
};

const ReviewCycle = mongoose.model("ReviewCycle", ReviewCycleSchema);

module.exports = { ReviewCycle };
