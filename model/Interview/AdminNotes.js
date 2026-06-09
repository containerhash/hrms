const mongoose = require("mongoose");

const adminNotesSchema = new mongoose.Schema(
  {
    interviewId: {
      type: String,
      ref: "Interview",
      required: true,
    },
    summary: {
      type: String,
      required: true,
    },
    strengths: {
      type: String,
    },
    weaknesses: {
      type: String,
    },
    focusAreas: {
      type: String,
    },
    suggestedQuestions: {
      type: String,
    },
    overallRating: {
      type: Number,
      min: 1,
      max: 5,
    },
    tags: [
      {
        type: String,
      },
    ],
    comments: {
      type: String,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    lastModifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },
  },
  { timestamps: true }
);

const AdminNotes = mongoose.model("adminNotesModel", adminNotesSchema);
module.exports = AdminNotes;
