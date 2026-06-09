const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const ObjectiveSettingSchema = new Schema(
  {
    permissions: [
      {
        role: { type: String },
        canAdd: { type: Boolean, default: false },
        canEdit: { type: Boolean, default: false },
        canDelete: { type: Boolean, default: false },
      },
    ],
    categoryLinking: {
      availableCategories: [{ type: String }],
    },
    rules: {
      minObjectivesPerCycle: { type: Number, default: 0 },
      minObjectivesPerCategory: { type: Number, default: 0 },
      autoLockReview: { type: Boolean, default: false },
    },
    progressTracking: {
      method: { type: String, default: "Manual update by employee" },
      kpiIntegrationStatus: { type: String, default: "Disconnected" },
    },
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

const ObjectiveSetting = mongoose.model(
  "ObjectiveSetting",
  ObjectiveSettingSchema
);
module.exports = { ObjectiveSetting };
