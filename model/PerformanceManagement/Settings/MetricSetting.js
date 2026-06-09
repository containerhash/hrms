const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const MetricSettingSchema = new Schema(
  {
    visibilityRules: {
      overallScore: {
        employee: { type: Boolean, default: true },
        manager: { type: Boolean, default: true },
        admin: { type: Boolean, default: true }
      },
      competencyScores: {
        employee: { type: Boolean, default: true },
        manager: { type: Boolean, default: true },
        admin: { type: Boolean, default: true }
      },
      peerFeedback: {
        employee: { type: Boolean, default: false }, // Often hidden or anonymous
        manager: { type: Boolean, default: true },
        admin: { type: Boolean, default: true }
      },
      privateNotes: {
        employee: { type: Boolean, default: false },
        manager: { type: Boolean, default: true },
        admin: { type: Boolean, default: true }
      },
    },
    alerts: {
      competencyGap: {
        enabled: { type: Boolean, default: false },
        threshold: { type: Number, default: 0 },
      },
      incompleteObjectives: { type: Boolean, default: false },
      autoHoldReview: { type: Boolean, default: false },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

const MetricSetting = mongoose.model("MetricSetting", MetricSettingSchema);
module.exports = { MetricSetting };
