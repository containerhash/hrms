const mongoose = require("mongoose");
const schema = mongoose.Schema;

const WFHUserRequest = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      index: true,
    },
    wfh_group_id: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "wfhgroup",
      index: true,
    },
    wfh_requestedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    validatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    status: {
      type: String,
      enum: ["pending", "rejected", "approved", "cancelled"],
      default: "pending",
    },
    totalWFHDays: {
      type: Number,
      default: 0,
    },
    note: { type: String },
    reason: { type: String },
    isReadByUser: { type: Boolean, default: false },
  },
  {
    timestamps: true,
  }
);
const WFHRequestRepository = mongoose.model("wfhrequest", WFHUserRequest);
module.exports = WFHRequestRepository;
