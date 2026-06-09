const mongoose = require("mongoose");
const updateAttendanceRecords = new mongoose.Schema({
  employeeId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Employee",
    required: true,
  },
  updatedFields: {
    type: Object,
    required: true,
  },
  status: {
    type: String,
    enum: ["accepted", "rejected", "pending"],
    required: true,
  },
  updatedAt: {
    type: Date,
    default: Date.now,
  },
  reason: {
    type: String,
  },
  isBulkAdd: {
    type: Boolean,
    default: false,
  },
  isReadByUser: {
    type: Boolean,
    default: false,
  },
  validatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Employee",
  },
});
const requestAttendace = mongoose.model(
  "RequestedAttendace",
  updateAttendanceRecords
);
module.exports = {
  requestAttendace,
};
