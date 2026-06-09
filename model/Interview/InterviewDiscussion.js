const mongoose = require("mongoose");

const seenBySchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    seenAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false }
);

const interviewDiscussionSchema = new mongoose.Schema(
  {
    interviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "interviewModel",
      required: true,
    },
    applicantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "applicantModel",
      required: true,
    },
    senderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    content: {
      type: String,
      required: true,
      trim: true,
    },
    seenBy: [seenBySchema],
  },
  { timestamps: true }
);

// Add index for fast retrieval of comments for an interview or applicant
interviewDiscussionSchema.index({ interviewId: 1, createdAt: 1 });
interviewDiscussionSchema.index({ applicantId: 1 });

const InterviewDiscussion = mongoose.model(
  "InterviewDiscussion",
  interviewDiscussionSchema
);

module.exports = InterviewDiscussion;
