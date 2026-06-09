const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const CompetencySettingSchema = new Schema(
  {
    roleProfile: {
      roleId: { type: String, required: true },
      role: { type: String, required: true },
      scale: { type: String, default: "1-5 Scale" },
      categoryTargets: [{
        categoryId: { type: Schema.Types.ObjectId, ref: "competencieCategory" },
        categoryName: { type: String, required: true },
        targetLevel: { type: Number, required: true, min: 1 },
      }],
    },
    gapDetection: {
      enabled: { type: Boolean, default: false },
      displayMethods: [{ type: String }],
    },
    thresholds: {
      minThresholdPercentage: { type: Number, default: 0 },
    },
    trainingIntegration: {
      modules: [{ type: String }],
      assignmentMethod: { type: String, default: "Manager assigns training" },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

const CompetencySetting = mongoose.model(
  "CompetencySetting",
  CompetencySettingSchema
);
module.exports = { CompetencySetting };
