const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const assignShiftSchema = new Schema(
  {
    shiftId: {
      type: String,
      required: true,
    },
    assignTo: [String],

    shiftNote: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

const assignShiftModel = mongoose.model("assignShiftModel", assignShiftSchema);
module.exports = assignShiftModel;
