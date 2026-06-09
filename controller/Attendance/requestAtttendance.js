const { ZkUserRecord } = require("../../model/Attendance/zkAttendance");
const { changeToNepaliDate } = require("../../Utils/dateUtils");
const {
  createAttendanceRecord,
  updateAttendanceRecord,
  saveAttendanceRecord,
} = require("../WFH/wfhrequest");
const {
  requestAttendace,
} = require("./../../model/Attendance/requestAttendance");
const { Employee } = require("./../../model/Employee/Employee");
const mongoose = require("mongoose");
const shiftModel = require("./../../model/Shift/shifts");
const logger = require("../../../logger");
const { Logger } = require("winston");

const getAttendanceRequest = async (req, res) => {
  let filteroptions = {};
  const { role } = req.query;

  // Get all working employee IDs
  const workingEmployees = await Employee.find({ status: "working" }).select(
    "_id"
  );
  const workingEmployeeIds = workingEmployees.map((emp) => emp._id);

  if (role === "USER") {
    filteroptions.employeeId = new mongoose.Types.ObjectId(req.user.empId);
  } else if (role === "MANAGER") {
    filteroptions.employeeId = new mongoose.Types.ObjectId(req.user.empId);
  } else {
    // For admin/other roles, filter by working employees
    filteroptions.employeeId = { $in: workingEmployeeIds };
  }

  const attendanceRequest = await requestAttendace
    .find(filteroptions)
    .sort({ "updatedFields.date": -1 })
    .populate({ path: "employeeId", select: "employeeName _id" })
    .lean()
    .then((requests) =>
      requests.map((request, index) => ({
        key: request._id,
        SN: index + 1,
        NAME: request.employeeId.employeeName,
        empId: request.employeeId._id,
        DATE: changeToNepaliDate(request.updatedFields.date),
        STATUS: request.updatedFields.status,
        CLOCKIN: request.updatedFields.entryTime,
        CLOCKOUT: request.updatedFields.exitTime,
        requestStatus: request.status,
        reason: request.reason,
        isBulkAdded: request.isBulkAdded || false,
        isReadByUser: request.isReadByUser || false,
      }))
    );

  res.status(200).json({ success: true, data: attendanceRequest });
};

const createAttendanceRequest = async (req, res) => {
  const { employeeName, date, entryTime, exitTime, status, ...rest } = req.body;
  const requestDate = new Date(date);
  const currentDate = new Date();
  currentDate.setHours(0, 0, 0, 0);
  const currentTime = new Date();
  try {
    if (!date || !employeeName || !status) {
      throw new Error("Required Field Missing");
    }
    if (entryTime === undefined && exitTime === undefined) {
      throw new Error("At least one of entryTime or exitTime is required ");
    }

    if (entryTime && exitTime && entryTime >= exitTime) {
      throw new Error("Entry Time cannot be greater than Exit Time");
    }

    if (requestDate > currentDate) {
      throw new Error("Attendance requests for future dates are not allowed");
    }

    if (requestDate.toDateString() === currentDate.toDateString()) {
      if (exitTime) {
        const [time, modifier] = exitTime.split(" ");
        const [hours, minutes] = time.split(":").map(Number);
        const adjustedHours =
          modifier === "PM" && hours < 12 ? hours + 12 : hours;

        const exitDate = new Date(requestDate);
        exitDate.setHours(adjustedHours, minutes, 0, 0);

        if (exitDate > currentTime) {
          throw new Error(
            "Exit time cannot be later than the current time for today's request."
          );
        }
      }
    }

    const employee = await Employee.findById(
      mongoose.Types.ObjectId(employeeName)
    );
    if (!employee) {
      throw new Error("Employee Not Found");
    }

    const exisitingAttendance = await requestAttendace.find({
      employeeId: mongoose.Types.ObjectId(employee._id),
      status: "pending",
      "updatedFields.date": date,
    });

    if (exisitingAttendance.length >= 2) {
      throw new Error(
        "You already have 2 requests for this date. No more requests allowed!"
      );
    }

    const attendanceRecord = new requestAttendace({
      employeeId: employee._id,
      updatedFields: {
        date: date,
        entryTime,
        exitTime,
        status,
      },
      status: "pending",
      ...rest,
    });

    attendanceRecord.save();
    return res
      .status(201)
      .json({ success: true, message: "Attendance record saved successfully" });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

const updateAttendanceRequest = async (req, res) => {
  const { requestid, status } = req.body;
  try {
    const attendanceRequest = await requestAttendace.findById(
      mongoose.Types.ObjectId(requestid)
    );
    if (!attendanceRequest) {
      throw new Error("Attendance Request Not Found");
    }
    const employee = await Employee.findById(attendanceRequest.employeeId);
    if (!employee) {
      throw new Error("Employee Not Found");
    }
    const shift = await shiftModel.findOne({
      "assignedTo.userSn": employee.employeeNumber,
    });

    if (!shift) {
      throw new Error("Shift Not Found");
    }

    const existingAttendance = await ZkUserRecord.findOneAndUpdate(
      { userSn: employee.employeeNumber },
      { userSn: employee.employeeNumber },
      { upsert: true, new: true }
    );

    const getFieldValue = (fieldName, defaultValue) => {
      return (
        attendanceRequest.updatedFields[fieldName] ??
        (existingRecord ? existingRecord[fieldName] : defaultValue) ??
        "-"
      );
    };

    const existingRecord = existingAttendance.attendanceByDate.find(
      (record) => record.date === attendanceRequest.updatedFields.date
    );

    if (existingRecord) {
      const isEntryTimeValid = () =>
        existingRecord.entryTime !== "" &&
        existingRecord.entryTime !== undefined &&
        existingRecord.entryTime !== null &&
        existingRecord.entryTime !== "-";

      const isExitTimeValid = () =>
        existingRecord.exitTime !== "" &&
        existingRecord.exitTime !== undefined &&
        existingRecord.exitTime !== null &&
        existingRecord.exitTime !== "-";
      const entryTimeValid = isEntryTimeValid();
      const exitTimeValid = isExitTimeValid();
      if (
        attendanceRequest.updatedFields.entryTime &&
        entryTimeValid &&
        !exitTimeValid &&
        !attendanceRequest.updatedFields.exitTime
      ) {
        attendanceRequest.updatedFields.exitTime = existingRecord.entryTime;
      }
    }

    switch (status) {
      case "accepted": {
        const updaterecord = createAttendanceRecord(
          {
            entryTime: getFieldValue("entryTime", undefined),
            exitTime: getFieldValue("exitTime", undefined),
            date: getFieldValue("date", undefined),
            status: getFieldValue("status", undefined),
            isholiday: false,
            isabsent: false,
            isweekend: false,
            isOnLeave: false,
            isValidated: true,
          },
          shift
        );

        if (existingRecord) {
          updateAttendanceRecord(
            employee.employeeNumber,
            attendanceRequest.updatedFields.date,
            updaterecord
          );
        } else {
          await saveAttendanceRecord(updaterecord, employee.employeeNumber);
        }

        break;
      }
      case "rejected": {
        if (attendanceRequest.status === "accepted" && existingRecord) {
          const revertedRecord = createAttendanceRecord(
            {
              entryTime: "-",
              exitTime: "-",
              date: attendanceRequest.updatedFields.date,
              status: "absent",
              isholiday: false,
              isabsent: true,
              isweekend: false,
              isOnLeave: false,
              isValidated: false,
            },
            shift
          );

          updateAttendanceRecord(
            employee.employeeNumber,
            attendanceRequest.updatedFields.date,
            revertedRecord
          );
        }
        break;
      }
      default:
        throw new Error(`Invalid status: ${status}`);
    }

    attendanceRequest.status = status;
    attendanceRequest.validatedBy = req.user.empId;
    await attendanceRequest.save();

    return res.status(200).json({
      success: true,
      message: `Attendance Request ${status} Successfully `,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};

const editAttendanceRequest = async (req, res) => {
  const { date, entryTime, exitTime, reason, status } = req.body;
  const { requestid } = req.params;
  try {
    if (!date || !requestid) {
      throw new Error("Required Field Missing");
    }
    if (
      (entryTime === undefined && exitTime === undefined) ||
      (entryTime === null && exitTime === null)
    ) {
      throw new Error("At least one of entryTime or exitTime is required ");
    }

    const updatedFields = {
      reason,
      "updatedFields.date": date,
      "updatedFields.entryTime": entryTime,
      "updatedFields.exitTime": exitTime,
      ...(status ? { "updatedFields.status": status } : {}),
    };

    const exisitingAttendance = await requestAttendace.findByIdAndUpdate(
      requestid,
      { $set: updatedFields },
      { new: true, runValidators: true }
    );

    if (!exisitingAttendance) {
      throw new Error("Attendance Request Not Found");
    }
    // Save the document
    await exisitingAttendance.save();

    return res.status(200).json({
      success: true,
      message: `Attendance Request edited Successfully `,
    });
  } catch (error) {
    console.log(error);
    return res.status(500).json({ success: false, message: error.message });
  }
};
const deleteAttendanceRequest = async (req, res) => {
  try {
    const { id } = req.params;

    const attendanceRequest = await requestAttendace.findById(id).populate("employeeId");
    if (!attendanceRequest) {
      return res.status(404).json({ success: false, message: "Attendance Request Not Found" });
    }

    const operator = await Employee.findOne({ email: req.user.email });
    const operatorName = operator ? operator.employeeName : req.user.email;
    const targetEmployeeName = attendanceRequest.employeeId ? attendanceRequest.employeeId.employeeName : "Unknown Employee";

    await requestAttendace.findByIdAndDelete(id);

    console.log(`[ATTENDANCE REQUEST DELETED] Record of employee "${targetEmployeeName}" (ID: ${attendanceRequest.employeeId?._id}) was DELETED by "${operatorName}" (Email: ${req.user.email}, ID: ${req.user.empId})`);

    res
      .status(200)
      .json({ success: true, message: "Attendance Request Deleted Successfully" });
  } catch (error) {
    console.error(error);
    res
      .status(500)
      .json({ success: false, message: "An error occurred while deleting the request" });
  }
};

// Process work hours calculation for all employees based on shift timings
const processWorkHours = (entryTime, exitTime, shift) => {
  let workHour = "";
  let morningStatus = "Timely In";
  let eveningStatus = "Timely Out";

  if (entryTime && exitTime && shift) {
    // Parse times in 12-hour format
    const parseTime = (timeStr) => {
      if (!timeStr) return { hours: 0, minutes: 0 };
      const [time, period] = timeStr.split(" ");
      let [hours, minutes] = time.split(":").map(Number);

      if (period === "PM" && hours < 12) hours += 12;
      if (period === "AM" && hours === 12) hours = 0;

      return { hours, minutes };
    };

    // Parse shift times
    const shiftStart = parseTime(shift.startTime);
    const shiftEnd = parseTime(shift.endTime);
    const entry = parseTime(entryTime);
    const exit = parseTime(exitTime);

    // Convert all times to minutes for easier comparison
    const shiftStartMinutes = shiftStart.hours * 60 + shiftStart.minutes;
    const shiftEndMinutes = shiftEnd.hours * 60 + shiftEnd.minutes;
    const entryInMinutes = entry.hours * 60 + entry.minutes;
    const exitInMinutes = exit.hours * 60 + exit.minutes;

    // Calculate work hours (in hours)
    const entryMs = (entry.hours * 60 + entry.minutes) * 60 * 1000;
    const exitMs = (exit.hours * 60 + exit.minutes) * 60 * 1000;
    const diffHrs = (exitMs - entryMs) / (1000 * 60 * 60);
    workHour = diffHrs.toFixed(2);

    // Determine morning status (Late/Timely In)
    const lateThreshold = shiftStartMinutes + 5; // 5 minutes grace period after shift start
    morningStatus = entryInMinutes > lateThreshold ? "Late In" : "Timely In";

    // Determine evening status (Early/Timely Out)
    const earlyThreshold = shiftEndMinutes - 5; // 5 minutes before shift end
    eveningStatus = exitInMinutes < earlyThreshold ? "Early Out" : "Timely Out";
  }

  return { workHour, morningStatus, eveningStatus };
};

// Validate that exit time is after entry time
const validateTiming = (entryTime, exitTime) => {
  if (!entryTime || !exitTime) return true; // Skip validation if either time is not provided

  const parseTime = (timeStr) => {
    const [time, period] = timeStr.split(" ");
    let [hours, minutes] = time.split(":").map(Number);

    // Convert to 24-hour format
    if (period === "PM" && hours < 12) hours += 12;
    if (period === "AM" && hours === 12) hours = 0;

    return { hours, minutes };
  };

  try {
    const entry = parseTime(entryTime);
    const exit = parseTime(exitTime);

    const entryInMinutes = entry.hours * 60 + entry.minutes;
    const exitInMinutes = exit.hours * 60 + exit.minutes;

    return exitInMinutes > entryInMinutes;
  } catch (error) {
    console.error("Error validating timing:", error);
    return false;
  }
};

// Bulk create attendance for multiple users (admin only)
const bulkCreateAttendanceRequests = async (req, res) => {
  try {
    const { date, entryTime, exitTime, status, reason, employeeIds } = req.body;

    // Validate timing
    if (entryTime && exitTime && !validateTiming(entryTime, exitTime)) {
      return res.status(400).json({
        success: false,
        message: "Clock-out time must be after clock-in time",
      });
    }

    // Basic validation
    if (
      !date ||
      !status ||
      !Array.isArray(employeeIds) ||
      employeeIds.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message: "date, status, and employeeIds[] are required",
      });
    }

    // Get employees and their shifts using both assignment methods
    const employees = await Employee.aggregate([
      {
        $match: {
          _id: { $in: employeeIds.map((id) => mongoose.Types.ObjectId(id)) },
          status: "working",
        },
      },
      {
        $lookup: {
          from: "shiftmodels",
          let: { empNumber: "$employeeNumber" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $or: [
                    { $in: ["$$empNumber", "$assignedTo.userSn"] },
                    { $eq: ["$employee", "$$empNumber"] },
                  ],
                },
              },
            },
          ],
          as: "shifts",
        },
      },
      {
        $match: {
          "shifts.0": { $exists: true },
        },
      },
      {
        $project: {
          _id: 1,
          employeeNumber: 1,
          shifts: 1,
        },
      },
    ]);

    if (employees.length === 0) {
      // If no employees with shifts found, try to proceed with employees without shift validation
      const employeesWithoutShifts = await Employee.find({
        _id: { $in: employeeIds.map((id) => mongoose.Types.ObjectId(id)) },
        status: "working",
      }).select("_id employeeNumber");

      if (employeesWithoutShifts.length === 0) {
        return res.status(400).json({
          success: false,
          message: "No working employees found with the provided IDs",
        });
      }

      // Use employees without shift validation
      employees = employeesWithoutShifts.map((emp) => ({
        _id: emp._id,
        employeeNumber: emp.employeeNumber,
        shifts: [{}], // Empty shift object to maintain compatibility
      }));
    }

    // Prepare requests and ZkUserRecord updates
    const requests = [];
    const bulkOps = [];

    // Format the date first
    const formattedDate = new Date(date)
      .toISOString()
      .split("T")[0]
      .replace(/-/g, "/");

    // Check for existing attendance records for this date with full attendance data
    const existingRecords = await ZkUserRecord.find(
      {
        "attendanceByDate.date": formattedDate,
        userSn: { $in: employees.map((e) => e.employeeNumber) },
      },
      { "attendanceByDate.$": 1, userSn: 1, _id: 1 }
    );

    // Separate employees into categories
    const employeesToProcess = [];
    const employeesToUpdate = [];
    const employeesToSkip = [];

    employees.forEach((emp) => {
      const existingRecord = existingRecords.find(
        (r) => r.userSn === emp.employeeNumber
      );
      if (!existingRecord) {
        // No record exists, create new
        employeesToProcess.push(emp);
      } else {
        const attendance = existingRecord.attendanceByDate.find(
          (a) => a.date === formattedDate
        );
        if (attendance && attendance.status === "absent") {
          // Record exists with 'absent' status, update it
          employeesToUpdate.push({ ...emp, recordId: existingRecord._id });
        } else if (attendance) {
          // Record exists with non-absent status, skip
          employeesToSkip.push(emp);
        } else {
          // No record for this date, create new
          employeesToProcess.push(emp);
        }
      }
    });

    if (employeesToProcess.length === 0 && employeesToUpdate.length === 0) {
      return res.status(200).json({
        success: true,
        message:
          "No new attendance records to create or update. All selected employees already have attendance records for this date.",
        stats: {
          totalSelected: employees.length,
          processed: 0,
          updated: 0,
          skipped: employeesToSkip.length,
        },
      });
    }

    // Process new attendance records
    for (const emp of employeesToProcess) {
      // Get the shift for this employee
      const employeeShift = emp.shifts?.[0];
      const { workHour, morningStatus, eveningStatus } = processWorkHours(
        entryTime,
        exitTime,
        employeeShift
      );

      requests.push({
        employeeId: emp._id,
        updatedFields: {
          date: formattedDate,
          entryTime: entryTime || null,
          exitTime: exitTime || null,
          workHour: workHour || "",
          morningStatus: morningStatus,
          eveningStatus: eveningStatus,
          status: status,
          isBulkAdded: true,
          isValidated: false,
        },
        status: "accepted",
        reason: reason || "Bulk attendance update",
      });
    }

    // Process updates to existing 'absent' records
    for (const emp of employeesToUpdate) {
      // Get the shift for this employee
      const employeeShift = emp.shifts?.[0];
      const { workHour, morningStatus, eveningStatus } = processWorkHours(
        entryTime,
        exitTime,
        employeeShift
      );

      requests.push({
        employeeId: emp._id,
        updatedFields: {
          date: formattedDate,
          entryTime: entryTime || null,
          exitTime: exitTime || null,
          workHour: workHour || "",
          morningStatus: morningStatus,
          eveningStatus: eveningStatus,
          status: status,
          isUpdated: true,
          isBulkAdded: true,
        },
        status: "accepted",
        reason: reason || "Updated from absent status",
        isBulkAdded: true,
      });

      // Prepare the update operation for ZkUserRecord
      const update = {
        $set: {
          "attendanceByDate.$.entryTime": entryTime || null,
          "attendanceByDate.$.exitTime": exitTime || null,
          "attendanceByDate.$.workHour": workHour || "",
          "attendanceByDate.$.morningStatus": morningStatus,
          "attendanceByDate.$.eveningStatus": eveningStatus,
          "attendanceByDate.$.status": status,
          "attendanceByDate.$.isUpdated": true,
          "attendanceByDate.$.lastModified": new Date(),
          "attendanceByDate.$.isBulkAdded": true,
          "attendanceByDate.$.isValidated": false,
        },
      };

      bulkOps.push({
        updateOne: {
          filter: {
            _id: emp.recordId,
            "attendanceByDate.date": formattedDate,
          },
          update: update,
        },
      });
    }

    // Process work hours for all employees

    // Prepare ZkUserRecord update for new records
    for (const emp of employeesToProcess) {
      // Get the shift for this employee
      const employeeShift = emp.shifts?.[0];
      const { workHour, morningStatus, eveningStatus } = processWorkHours(
        entryTime,
        exitTime,
        employeeShift
      );

      bulkOps.push({
        updateOne: {
          filter: { userSn: emp.employeeNumber },
          update: {
            $setOnInsert: { userSn: emp.employeeNumber },
            $push: {
              attendanceByDate: {
                date: formattedDate,
                entryTime: entryTime || null,
                exitTime: exitTime || null,
                workHour: workHour || "",
                morningStatus: morningStatus,
                eveningStatus: eveningStatus,
                status: status.toLowerCase(),
                isValidated: false,
                isOutstation: false,
                isOnLeave: false,
                isBulkAdded: true,
                remarks: reason || "Bulk attendance update",
                lastModified: new Date(),
              },
            },
          },
          upsert: true,
        },
      });
    }

    // Log the operations being performed
    console.log("Creating attendance requests:", requests.length);
    console.log("Updating ZkUserRecords:", bulkOps.length);

    // Execute operations in parallel
    const [insertResult, updateResult] = await Promise.all([
      requests.length > 0
        ? requestAttendace.insertMany(requests)
        : Promise.resolve([]),
      bulkOps.length > 0
        ? ZkUserRecord.bulkWrite(bulkOps)
        : Promise.resolve({ matchedCount: 0, modifiedCount: 0 }),
    ]);

    console.log("Operation results:", {
      newRecords: insertResult?.length || 0,
      updatedRecords: updateResult?.modifiedCount || 0,
      skippedRecords: employeesToSkip.length,
      totalProcessed:
        (insertResult?.length || 0) + (updateResult?.modifiedCount || 0),
    });

    return res.status(201).json({
      success: true,
      message: `Successfully processed attendance for ${employees.length} employees`,
      stats: {
        totalSelected: employees.length,
        created: insertResult?.length || 0,
        updated: updateResult?.modifiedCount || 0,
        skipped: employeesToSkip.length,
      },
      details: {
        created: insertResult?.map((r) => r._id) || [],
        updated: updateResult?.modifiedCount
          ? `Updated ${updateResult.modifiedCount} records`
          : "No updates",
        skipped: employeesToSkip.map((e) => e.employeeNumber),
      },
    });
  } catch (error) {
    console.error("Bulk attendance error:", error);
    return res.status(500).json({
      success: false,
      message: "Failed to process bulk attendance",
      error: error.message,
    });
  }
};

module.exports = {
  getAttendanceRequest,
  createAttendanceRequest,
  updateAttendanceRequest,
  deleteAttendanceRequest,
  editAttendanceRequest,
  bulkCreateAttendanceRequests,
};
