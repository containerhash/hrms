const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const daysOfWeek = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];
const employeeSchema = new mongoose.Schema(
  {
    userSn: {
      type: Number,
    },
    employeeName: {
      type: String,
    },
  },
  {
    timestamps: true,
  }
);

const shiftSchema = new Schema(
  {
    shiftName: {
      type: String,
      required: true,
    },
    startTime: { type: String, required: true },
    endTime: { type: String, required: true },
    workingDay: {
      type: [String],
      enum: daysOfWeek,
    },
    shiftSchedule: {
      type: String,
      require: true,
    },
    device: [
      {
        type: mongoose.Types.ObjectId,
        ref: "DeviceManager",
      },
    ],

    assignedTo: [employeeSchema],
    employee: { type: mongoose.Types.ObjectId, ref: "Employee" },
  },
  {
    timestamps: true,
  }
);

const shiftModel = mongoose.model("shiftModel", shiftSchema);
module.exports = shiftModel;
