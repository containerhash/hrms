const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const AnnouncementSchema = new Schema(
  {
    topic: {
      type: String,
      required: true,
      trim: true,
    },
    eventDate: {
      type: Date,
      required: true,
    },
    type: {
      type: String,
      enum: ["notice", "invitation"],
      required: true,
      lowercase: true,
      trim: true,
    },
    details: {
      type: String,
      required: true,
      trim: true,
    },
    imageUrl: {
      type: String,
    },
    imageFileName: {
      // S3 object key/file name for deletion
      type: String,
    },
    imageExpiresAt: {
      // eventDate + 30 days
      type: Date,
    },
    recipients: {
      // list of emails to notify; if empty we send to all employees
      type: [String],
      default: [],
    },
    scheduleSendAt: {
      type: Date,
    },
    sentAt: {
      type: Date,
    },
    attendees: [
      {
        type: Schema.Types.ObjectId,
        ref: "Employee",
      },
    ],
    declined: [
      {
        type: Schema.Types.ObjectId,
        ref: "Employee",
      },
    ],
  },
  { timestamps: true }
);

const Announcement = mongoose.model("Announcement", AnnouncementSchema);
module.exports = { Announcement };
