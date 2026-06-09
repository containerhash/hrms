const mongoose = require("mongoose");
const Schema = mongoose.Schema;
const { Logger } = require("../../../logger");

const jobSchema = new Schema({
  title: {
    type: String,
    required: true,
  },
  jobDetail: { type: String, required: true },
  employmentType: {
    type: String,
    required: true,
  },
  minExperience: {
    type: String,
    required: true,
  },
  descriptions: {
    type: String,
    required: true,
  },
  qnrs: {
    type: String,
    required: true,
  },
  country: {
    type: String,
    required: true,
  },
  city: {
    type: String,
    required: true,
  },
  status: {
    type: String,
    enum: ["open", "closed"],
    default: "open",
  },
  jobType: {
    type: String,
    enum: ["hybrid", "onsite", "remote"],
    default: "onsite",
  },
  jobView: {
    type: Number,
    default: 0,
  },
  createdAt: {
    type: Date,
    default: Date.now,
  },
  sessionNumber: {
    type: Number,
    default: 1,
    required: true,
  },
});

// Pre-save hook to handle session number increment when job is reopened
jobSchema.pre("save", function (next) {
  if (this.isModified("status") && this.status === "open") {
    const wasClosed = this.statusChangeWasFromClosed(this);
    if (wasClosed) {
      this.sessionNumber += 1;
      Logger.printInfo(
        `Job ${this._id} session incremented to ${this.sessionNumber}`
      );
    }
  }
  next();
});

// Method to check if status change was from closed to open
jobSchema.methods.statusChangeWasFromClosed = function () {
  if (this.isNew) return false;

  const original = this.constructor.findById(this._id).select("status").lean();
  return this.status === "open" && original && original.status === "closed";
};

const jobModel = mongoose.model("jobModel", jobSchema);
module.exports = jobModel;
