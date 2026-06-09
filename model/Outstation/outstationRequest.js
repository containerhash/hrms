const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const OutstationRequestSchema = new Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
      index: true,
    },
    requestedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    destination: {
      type: String,
      required: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "cancelled"],
      default: "pending",
    },
    summary: {
      type: String,
      required: true,
    },
    note: {
      type: String,
    },
    isReadByUser: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

const OutstationModal = mongoose.model(
  "outstationrequest",
  OutstationRequestSchema
);
module.exports = OutstationModal;
