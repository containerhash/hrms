const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const AISettingSchema = new Schema(
  {
    enabled: { type: Boolean, default: false },
    dataSources: [{ type: String }],
    thresholdsRules: { type: String }, // Placeholder for more complex rules
    updatedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);

const AISetting = mongoose.model("AISetting", AISettingSchema);
module.exports = { AISetting };
