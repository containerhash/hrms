const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const GeneralSettingSchema = new Schema(
  {
    reviewCycle: {
      frequency: { type: String, default: "Quarterly" },
      startDate: { type: Date },
      endDate: { type: Date },
      autoReminder: {
        value: { type: Number, default: 7 },
        unit: { type: String, default: "Days" },
      },
    },
    ratingScale: {
      type: { type: String, default: "1-5 Scale" },
      labels: [
        {
          value: { type: Number },
          label: { type: String },
        },
      ],
    },
    thresholds: {
      minObjectives: { type: Number, default: 0 },
      minCompletionPercentage: { type: Number, default: 0 },
      minPeerReviews: { type: Number, default: 0 },
    },
    weightage: {
      objectives: { type: Number, default: 0 },
      competencies: { type: Number, default: 0 },
      reviews: { type: Number, default: 0 },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

const GeneralSetting = mongoose.model("GeneralSetting", GeneralSettingSchema);
module.exports = { GeneralSetting };
