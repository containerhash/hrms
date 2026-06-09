const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const Holiday = new Schema(
  {
    holidayName: { type: String, required: true },
    applicableTo: {
      type: String,
      enum: ["male", "female", "other", "all"],
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    notes: { type: String },
    isDeleted: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);

const HolidaySchema = mongoose.model("Holiday", Holiday);
module.exports = HolidaySchema;
