const { Schema, model } = require("mongoose");
const MilestoneSchema = new Schema({
  taskName: {
    type: String,
    required: false,
  },
  isChecked: {
    type: Boolean,
    required: false,
    default: false,
  },
});

const NoteSchema = new Schema(
  {
    note: {
      type: String,
      required: false,
    },
    user: {
      type: String,
      enum: ["manager", "user"],
      default: "user",
    },
  },
  { timestamps: true }
);
const developmentPlan = new Schema(
  {
    competencie: {
      type: Schema.Types.ObjectId,
      ref: "competencie",
      required: true,
    },
    assignTo: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
    description: {
      type: String,
      required: true,
    },
    date: { type: Date, required: true },
    mileStone: [MilestoneSchema],
    createdBy: { type: Schema.Types.ObjectId, ref: "Employee", required: true },
    status: {
      type: Number,
      required: false,
      default: 0,
    },
    note: [NoteSchema],
  },

  { timestamps: true }
);

const DevelopmentPlan = model("developmentPlan", developmentPlan);

module.exports = { DevelopmentPlan };
