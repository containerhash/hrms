const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const scheduleSchema = new Schema(
  {
    interviewId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "interviewModel",
      required: true,
    },
    scheduledBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },

    status: {
      type: String,
      enum: ["Scheduled", "Cancelled", "Completed", "Pending", "Rescheduled"],
      default: "Pending",
    },
    reminderSent: {
      type: Boolean,
      default: false,
    },
    // Google Calendar specific fields
    googleEventId: {
      type: String,
    },
    meetLink: {
      type: String,
    },
    calendarEventData: {
      type: Object,
    },
  },
  { timestamps: true }
);

const scheduleModel = mongoose.model("scheduleModel", scheduleSchema);
module.exports = scheduleModel;
