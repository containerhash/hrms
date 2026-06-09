const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const feedbackSchema = new Schema(
  {
    scheduleId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "scheduleModel",
      required: true,
    },
    rating: {
      type: Number,
      min: 1,
      max: 5,
      required: true,
    },
    strengths: {
      type: String,
      required: true,
    },
    weaknesses: {
      type: String,
      required: true,
    },
    recommendation: {
      type: String,
      enum: ["Strongly Recommend", "Recommend", "Do Not Recommend"],
      required: true,
    },
    additionalNotes: {
      type: String,
    },
    status: {
      type: String,
      enum: ["Pending", "Completed"],
      default: "Pending",
    },
    isArchived: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

const feedbackModel = mongoose.model("feedbackModel", feedbackSchema);
module.exports = feedbackModel;
