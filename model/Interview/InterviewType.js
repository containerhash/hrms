const mongoose = require("mongoose");

const interviewTypeSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, lowercase: true, unique: true },
    displayName: { type: String, required: true, trim: true },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "Employee" },
  },
  { timestamps: true }
);

const InterviewType = mongoose.model("InterviewType", interviewTypeSchema);
module.exports = InterviewType;
