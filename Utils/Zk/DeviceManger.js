const dotenv = require("dotenv");
const mongoose = require("mongoose");
const { Device } = require("../../model/Zk/Device");
const { processDeviceLogs } = require("../../../migration/update_zk_log");
const ZKLib = require("zklib-js");
const Logger = require("./../../../logger")("devicemanager.js");
dotenv.config({ path: "../../config.env" });
const dayjs = require("dayjs");
const { update_attendance } = require("../../../migration/update_attendance");
const addDevice = async (req, res) => {
  const { IpAddress, ...rest } = req.body;
  try {
    const device = await Device.create(req.body);
    res.status(201).json({
      success: true,
      message: "Device added successfully",
      device,
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, error: error || "Something went wrong" });
  }
};
const getDevice = async (req, res) => {
  try {
    const device = await Device.find({});
    if (!device) {
      return res
        .status(400)
        .json({ success: false, error: "Device not found!" });
    }
    // Ensure status is always present for frontend
    const normalized = device.map((d) => ({
      ...d.toObject(),
      status: d.status || "unknown",
    }));
    res.status(200).json({
      success: true,
      message: "Device fetched successfully",
      device: normalized,
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, error: error || "Something went wrong" });
  }
};
const updateDevice = async (req, res) => {
  const { id } = req.params;
  try {
    const device = await Device.findByIdAndUpdate(
      mongoose.Types.ObjectId(id),
      req.body,
      {
        new: true,
      }
    );
    if (!device) {
      return res
        .status(400)
        .json({ success: false, error: "Device not found!" });
    }
    res.status(200).json({
      success: true,
      message: "Device Updated successfully",
      device,
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, error: error || "Something went wrong" });
  }
};

const syncDevice = async (req, res) => {
  const { id } = req.params;
  try {
    const device = await Device.findById(mongoose.Types.ObjectId(id));
    if (!device) {
      throw new Error("Device Not found");
    }
    const IpAddress = device.IpAddress;
    if (!IpAddress) {
      throw new Error("Invalid IP Address");
    }

    const currentDate = dayjs().format("YYYY/MM/DD");
    const currentTime = dayjs().format("hh:mm a");

    let deviceInstance = new ZKLib(
      IpAddress,
      device.port,
      device.timeout,
      device.inport
    );
    if (!deviceInstance) {
      throw new Error("Device Offline");
    }

    await deviceInstance.createSocket();

    // Process logs and determine status based on records presence
    const result = await processDeviceLogs(deviceInstance);
    await deviceInstance.disconnect();

    const status = result?.hasRecords ? "success" : "no_records"; // connected but no records

    // Only update date/time on successful data sync (records present)
    const updateSet = {
      date: currentDate,
      time: currentTime,
      status: status,
    };

    await Device.findByIdAndUpdate(id, { $set: updateSet }, { new: true });

    await update_attendance();

    res.status(200).json({
      success: true,
      message:
        status === "success"
          ? "Device Sync Successful"
          : "Connected. No records in device",
    });

    Logger.printInfo(
      `Device sync requested by ${req.user.email} completed with status '${status}' on ${currentDate} at ${currentTime}.`
    );
  } catch (error) {
    // On any error, mark device status as error_connecting, do not update date/time
    try {
      const { id } = req.params;
      await Device.findByIdAndUpdate(
        id,
        { $set: { status: "error_connecting" } },
        { new: true }
      );
    } catch (_) {
      // ignore secondary errors
    }

    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      error: error.message || "Something went wrong",
    });
  }
};

const deleteDevice = async (req, res) => {
  const { id } = req.params;
  try {
    const device = await Device.findByIdAndDelete(mongoose.Types.ObjectId(id), {
      new: true,
    });
    if (!device) {
      return res
        .status(400)
        .json({ success: false, error: "Device not found!" });
    }
    res.status(200).json({
      success: true,
      message: `${device.deviceName} deleted successfully`,
    });
  } catch (error) {
    res
      .status(500)
      .json({ success: false, error: error || "Something went wrong" });
    Logger.printError(error, req);
  }
};

module.exports = {
  addDevice,
  getDevice,
  updateDevice,
  syncDevice,
  deleteDevice,
};
