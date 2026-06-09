const mongoose = require("mongoose");
const moment = require("moment");
const OutstationRequest = require("../../model/Outstation/outstationRequest");
const { ZkUserRecord } = require("../../model/Attendance/zkAttendance");
const shiftModel = require("../../model/Shift/shifts");
const Logger = require("../../../logger")("outstationAttendanceCron");

/**
 * Create an attendance record object
 * @param {Object} item - Attendance data
 * @param {Object} shift - Shift information
 * @returns {Object} Formatted attendance record
 */
function createAttendanceRecord(item, shift) {
  const {
    entryTime,
    exitTime,
    date,
    status,
    isholiday,
    isabsent,
    isweekend,
    isOnLeave,
    isValidated = false,
  } = item;

  let workHour = 0;

  // Only calculate work hours if both entry and exit times exist
  if (entryTime && exitTime && entryTime !== "-" && exitTime !== "-") {
    const checkInTime = moment(entryTime, "hh:mm A");
    const checkOutTime = moment(exitTime, "hh:mm A");
    workHour = checkOutTime.diff(checkInTime, "hours", true).toFixed(2);
  }

  // Get shift timings
  const standardCheckInTime = moment(shift.startTime, "hh:mm A").format(
    "HH:mm"
  );
  const standardCheckOutTime = moment(shift.endTime, "hh:mm A").format("HH:mm");

  // Format entry/exit times for comparison
  const checkInTime =
    entryTime !== "-" ? moment(entryTime, "hh:mm A").format("HH:mm") : "";

  // Determine statuses
  const isLateIn = checkInTime && checkInTime > standardCheckInTime;
  const isEarlyOut =
    exitTime !== "-" &&
    moment(exitTime, "hh:mm A").format("HH:mm") < standardCheckOutTime;

  return {
    date,
    entryTime: entryTime,
    exitTime: exitTime,
    workHour: parseFloat(workHour).toFixed(2),
    morningStatus: entryTime === "-" ? "-" : isLateIn ? "Late In" : "Timely In",
    eveningStatus:
      exitTime === "-" ? "-" : isEarlyOut ? "Early Out" : "Timely Out",
    holiday: isholiday || false,
    absent: isabsent || false,
    weekend: isweekend || false,
    status: status || "outstation",
    isOnLeave: isOnLeave || false,
    isOutstation: true, // Keep this flag but use 'present' status
    isValidated: isValidated || false,
  };
}

/**
 * Save attendance record
 * @param {Object} attendanceRecord - The attendance record to save
 * @param {string} userSn - Employee number
 */
async function saveAttendanceRecord(attendanceRecord, userSn) {
  const existingRecord = await ZkUserRecord.findOne({ userSn });

  if (!existingRecord) {
    const newRecord = new ZkUserRecord({
      userSn,
      attendanceByDate: [attendanceRecord],
    });
    await newRecord.save();
  } else {
    await ZkUserRecord.findOneAndUpdate(
      { userSn },
      { $push: { attendanceByDate: attendanceRecord } },
      { new: true }
    ).exec();
  }
}

/**
 * Update attendance record
 * @param {string} userSn - Employee number
 * @param {string} date - Date in YYYY/MM/DD format
 * @param {Object} attendanceRecord - The attendance record to update
 */
async function updateAttendanceRecord(userSn, date, attendanceRecord) {
  await ZkUserRecord.updateOne(
    {
      userSn,
      "attendanceByDate.date": date,
    },
    {
      $set: { "attendanceByDate.$": attendanceRecord },
    }
  ).exec();
}

/**
 * Handle outstation attendance for a single employee
 * @param {string} userSn - Employee number
 * @param {string} date - Date in YYYY/MM/DD format
 * @param {string} time - Time in hh:mm A format
 * @param {boolean} isClockIn - Whether this is a clock-in record
 */
async function handleOutstationAttendance(userSn, date, time, isClockIn) {
  try {
    // Get employee's shift
    const shift = await shiftModel.findOne({ "assignedTo.userSn": userSn });
    if (!shift) {
      throw new Error(`No shift found for employee ${userSn}`);
    }

    // Find existing attendance record
    const existingAttendance = await ZkUserRecord.findOne({ userSn });
    let existingRecord = null;

    if (existingAttendance) {
      existingRecord = existingAttendance.attendanceByDate.find(
        (r) => r.date === date
      );
    }

    // Skip if already processed for clock-in
    if (isClockIn && existingRecord?.status === "present") {
      return;
    }

    // Create or update attendance record
    const attendanceRecord = createAttendanceRecord(
      {
        entryTime: isClockIn ? time : existingRecord?.entryTime || "-",
        exitTime: isClockIn ? existingRecord?.exitTime || "-" : time,
        date,
        status: "present",
        isholiday: existingRecord?.holiday || false,
        isabsent: existingRecord?.absent || false,
        isweekend: existingRecord?.weekend || false,
        isOnLeave: existingRecord?.isOnLeave || false,
        isValidated: existingRecord?.isValidated || false,
      },
      shift
    );

    // Save or update the record
    if (existingRecord) {
      await updateAttendanceRecord(userSn, date, attendanceRecord);
    } else {
      await saveAttendanceRecord(attendanceRecord, userSn);
    }

    Logger.printInfo(
      `[Outstation] Marked ${isClockIn ? "in" : "out"} for user ${userSn}`
    );
  } catch (error) {
    Logger.printError(
      `[Outstation] Error processing user ${userSn}: ${error.message}`
    );
    throw error;
  }
}

/**
 * Mark outstation attendance for all approved outstation requests for today.
 * @param {"in"|"out"} timeType - "in" for 9am clock-in, "out" for 6pm clock-out
 */
async function markOutstationAttendance(timeType = "in") {
  try {
    const today = moment().format("YYYY/MM/DD");
    const time = timeType === "in" ? "09:00 AM" : "06:00 PM";
    const isClockIn = timeType === "in";

    Logger.printInfo(
      `[Outstation] Starting auto-marking ${timeType} attendance at ${time}`
    );

    const now = new Date();
    const startOfDay = new Date(now);
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date(now);
    endOfDay.setHours(23, 59, 59, 999);

    // Log the date range being used
    Logger.printInfo(
      `[Outstation] Looking for requests between ${startOfDay} and ${endOfDay}`
    );

    // Find all approved outstation requests for today
    let requests = [];
    try {
      requests = await OutstationRequest.find({
        status: "approved",
        $or: [
          // Single day request
          {
            startDate: { $lte: endOfDay },
            endDate: { $gte: startOfDay },
          },
          // Multi-day request that includes today
          {
            startDate: { $lte: endOfDay },
            endDate: { $gte: startOfDay },
          },
        ],
      })
        .populate({
          path: "employeeId",
          select: "employeeNumber",
        })
        .lean();

      // Log the raw query results
      Logger.printInfo(`[Outstation] Found ${requests.length} requests`);
    } catch (error) {
      Logger.printError(
        `[Outstation] Error fetching requests: ${error.message}`
      );
      Logger.printError(error.stack);
      requests = [];
    }

    if (!requests || !requests.length) {
      Logger.printInfo(
        "[Outstation] No approved outstation requests found for today"
      );
      return;
    }

    // Processing happens silently now

    // Process each request in parallel with error handling
    await Promise.all(
      requests.map(async (req) => {
        try {
          if (!req.employeeId) {
            Logger.printWarn(
              `[Outstation] No employee associated with request ${req._id}`
            );
            return;
          }

          const userSn = req.employeeId.employeeNumber;
          if (!userSn) {
            Logger.printWarn(
              `[Outstation] Employee number not found for employee ${req.employeeId._id}`
            );
            return;
          }

          await handleOutstationAttendance(userSn, today, time, isClockIn);
        } catch (error) {
          Logger.printError(
            `[Outstation] Error processing request ${req._id}: ${error.message}`
          );
        }
      })
    );
  } catch (error) {
    Logger.printError(`[Outstation] Fatal error: ${error.message}`);
    Logger.printError(error.stack);
    throw error;
  }
}

module.exports = { markOutstationAttendance };
