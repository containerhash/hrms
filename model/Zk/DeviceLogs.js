const { Schema, model } = require("mongoose");
const mongoose = require("mongoose");

const DeviceLogs = new Schema({
  userSn: {
    type: Number,
    required: true,
  },
  deviceUserId: {
    type: String,
    required: true,
  },
  verifyType: {
    type: Number,
    required: true,
  },
  recordTime: {
    type: Date,
    required: true,
  },
  verifyState: {
    type: Number,
    required: true,
  },
  ip: {
    type: String,
    required: true,
  },
});

const DeviceLogs1 = model("DeviceLogs1", DeviceLogs);
const DeviceLogs2 = model("DeviceLogs2", DeviceLogs);
module.exports = { DeviceLogs1, DeviceLogs2 };
