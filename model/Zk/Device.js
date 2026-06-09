const { Schema, model } = require("mongoose");
const mongoose = require("mongoose");
const { decryptToken } = require("../../Utils/tokenUtils");

const DeviceManager = new Schema({
  deviceName: {
    type: String,
    required: true,
  },
  IpAddress: {
    type: String,
    required: true,
  },
  port: {
    type: Number,
    // required: true,
  },
  timeout: {
    type: Number,
    default: 5200,
    // required: true,
  },
  inport: {
    type: Number,
    default: 5000,
    // required: true,
  },
  date: {
    type: String,
  },
  time: {
    type: String,
  },

  location: {
    type: String,
    required: true,
  },
  status: {
    type: String, // values: 'success' | 'no_records' | 'error_connecting' | 'unknown'
    default: "unknown",
  },
});
const Device = model("DeviceManager", DeviceManager);

module.exports = { Device };
