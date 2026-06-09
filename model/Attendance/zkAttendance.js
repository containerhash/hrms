const mongoose = require("mongoose");
const Schema = mongoose.Schema;

mongoose.set("strictQuery", false);

const ZkAttendancerecordSchema = new Schema({
  userSn: {
    type: Number,
  },
  attendanceByDate: [
    {
      date: { type: String, index: true },
      entryTime: {
        type: String,
      },
      exitTime: {
        type: String,
      },
      workHour: {
        type: String,
      },
      morningStatus: {
        type: String,
      },
      eveningStatus: {
        type: String,
      },

      isValidated: {
        default: false,
        type: Boolean,
      },
      isOutstation: {
        default: false,
        type: Boolean,
      },
      isBulkAdded: {
        default: false,
        type: Boolean,
      },

      status: {
        type: String,
        default: "absent",
        enum: [
          "absent",
          "present",
          "WFH",
          "leave",
          "holiday",
          "weekend",
          "halfdayleave",
          "wfhpending",
        ],
      },

      remarks: {
        type: String,
      },
    },
  ],
});

const ZkUserRecord = mongoose.model(
  "attendancerecords",
  ZkAttendancerecordSchema
);
const OldOfficeSchema = mongoose.model(
  "OldOfficeData",
  ZkAttendancerecordSchema
);
const NewOfficeSchema = mongoose.model(
  "NewOfficeData",
  ZkAttendancerecordSchema
);
module.exports = { ZkUserRecord, OldOfficeSchema, NewOfficeSchema };
