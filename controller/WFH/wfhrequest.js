const mongoose = require("mongoose");
const { isValidObjectId } = mongoose;
const Employee = require("../../model/Employee/Employee");
const WFHGroupRepository = require("../../model/WFH/wfhgroup");
const WFHRequestRepository = require("../../model/WFH/wfhrequest");
const {
  calculateDifferenceInDays,
  getDatesBetween,
} = require("../../Utils/leave.utils");
const { ZkUserRecord } = require("../../model/Attendance/zkAttendance");
const logger = require("./../../../logger")("wfhrequest.js");
const moment = require("moment");
const shiftModel = require("./../../model/Shift/shifts");
const {
  Nepalimonths,
  changeToNepaliDate,

  daysOfWeek,
  checkForWeekends,
} = require("../../Utils/dateUtils");

const NepaliDate = require("nepali-date-converter");
const { sendLeaveNotificationTOManager } = require("../../service/mailService");
const { sendSlackNotification } = require("../../Utils/notify");

const handleclockinrequest = async (req, res) => {
  try {
    const date = moment().format("YYYY/MM/DD");

    const clockTime = moment().format("hh:mm A");

    const user = await Employee.Employee.findOne({ email: req.user.email });
    const userSn = user.employeeNumber;

    if (!user) {
      throw new Error("User Not Found");
    }
    const wfh_group = await WFHGroupRepository.findOne({
      "applicableTo.employeeId": user._id,
    });

    if (!wfh_group) {
      throw new Error("You are not eligible to clock in");
    }

    const shift = await shiftModel.findOne({ "assignedTo.userSn": userSn });
    if (!shift) {
      throw new Error("Shift Not Found");
    }

    const existingAttendance = await ZkUserRecord.findOne({
      userSn: user.employeeNumber,
    });

    let existingRecordIndex = [];
    if (existingAttendance) {
      existingRecordIndex = existingAttendance.attendanceByDate.filter(
        (existingRecord) => existingRecord.date === date
      );
    }
    if (existingAttendance && existingRecordIndex.length > 0) {
      let clockin = existingRecordIndex[0].entryTime !== "";
      if (clockin)
        throw new Error("You have already clocked in at " + clockTime);
    }

    const whf_group_type = wfh_group.wfh_group_type;
    switch (whf_group_type) {
      case "regular":
        try {
          await handleRegularClockInRequest(
            existingRecordIndex,
            date,
            clockTime,
            userSn,
            shift
          );
        } catch (error) {
          throw new Error(error.message);
        }
        break;
      case "partial":
        try {
          await handlePartialClockInRequest(
            existingRecordIndex,
            wfh_group,
            date,
            clockTime,
            user,
            shift,
            userSn
          );
        } catch (error) {
          throw new Error(error.message);
        }
        break;
      default:
        throw new Error("Invalid WFH Group Type");
    }

    res.status(200).json({
      success: true,
      message: "You have successfully clocked in at " + clockTime,
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const handleclockoutrequest = async (req, res) => {
  try {
    const date = moment().format("YYYY/MM/DD");
    const clockTime = moment().format("hh:mm A");
    const user = await Employee.Employee.findOne({ email: req.user.email });
    const userSn = user.employeeNumber;

    if (!user) {
      throw new Error("User Not Found");
    }

    const existingAttendance = await ZkUserRecord.findOne({
      userSn: user.employeeNumber,
    });

    let existingRecordIndex = existingAttendance.attendanceByDate.filter(
      (existingRecord) => existingRecord.date === date
    );

    if (existingAttendance && existingRecordIndex.length > 0) {
      let wfh =
        existingRecordIndex[0].status === "WFH" ||
        existingRecordIndex[0].status === "halfdayleave";

      if (existingRecordIndex[0].status === "wfhpending") {
        throw new Error("Please wait for approval. You are in WFH pending");
      }
      if (!wfh) {
        throw new Error(`You are not in WFH `);
      }

      const startTime = existingRecordIndex[0].entryTime;
      const endTime = existingRecordIndex[0].exitTime;

      const validStartTime = moment(startTime, "hh:mm A").isValid();
      const validEndTime = moment(endTime, "hh:mm A").isValid();

      if (validStartTime && validEndTime) {
        throw new Error(
          "You have already clocked out at " + existingRecordIndex[0].exitTime
        );
      }

      if (!validStartTime) {
        throw new Error("You have not clocked in yet");
      }

      const shift = await shiftModel.findOne({ "assignedTo.userSn": userSn });
      if (!shift) {
        throw new Error("Shift Not Found");
      }

      const updaterecord = createAttendanceRecord(
        {
          entryTime: existingRecordIndex[0].entryTime,
          exitTime: clockTime,
          date,
          status: existingRecordIndex[0].status,
          isholiday: existingRecordIndex[0].holiday,
          isabsent: existingRecordIndex[0].absent,
          isweekend: existingRecordIndex[0].weekend,
          isOnLeave: existingRecordIndex[0].isOnLeave,
        },
        shift
      );

      await updateAttendanceRecord(userSn, date, updaterecord);
      res.status(200).json({
        success: true,
        message: "You have successfully clocked out at " + clockTime,
      });
    }
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const addWfhRequest = async (req, res) => {
  const {
    requestedTo: wfh_requestedTo,
    startDate,
    endDate,
    ...rest
  } = req.body;

  try {
    const newStartDate = new Date(startDate);
    const newEndDate = new Date(endDate);
    const today = new Date();

    today.setHours(0, 0, 0, 0);

    if (newStartDate < today || newEndDate < today) {
      throw new Error("Start date or end date cannot be in the past.");
    }

    if (startDate > endDate) {
      throw new Error("startDate cannot be after endDate");
    }

    const total_wfh_applied = calculateDifferenceInDays(startDate, endDate);

    const user = await Employee.Employee.findOne({ email: req.user.email });

    if (!user) {
      throw new Error("User Not Found");
    }

    if (!wfh_requestedTo || !startDate || !endDate) {
      throw new Error("Missing Required Fields");
    }

    const wfh_group = await WFHGroupRepository.findOne({
      "applicableTo.employeeId": user._id,
    });

    if (!wfh_group) {
      throw new Error("You are not eligible to request for WFH");
    }

    const requestedToEmployee =
      await Employee.Employee.findById(wfh_requestedTo);

    if (!requestedToEmployee) {
      throw new Error("Managers/Admins Not Found");
    }

    const overlapping_wfh_request = await WFHRequestRepository.findOne({
      employeeId: user._id,
      status: "pending",
      $or: [
        { startDate: { $lte: newEndDate }, endDate: { $gte: newStartDate } },
      ],
    });

    if (overlapping_wfh_request) {
      throw new Error(
        "The new WFH request dates overlap with an existing request."
      );
    }

    const MAX_PENDING_LEAVES = 4;

    await WFHRequestRepository.countDocuments({
      employeeId: user._id,
      status: "pending",
    }).then((count) => {
      if (count >= MAX_PENDING_LEAVES) {
        throw new Error(
          `Please wait for a response to your previous wfh  request.  `
        );
      }
      return count;
    });

    const weekendDays = await shiftModel
      .findOne({
        "assignedTo.userSn": user.employeeNumber,
      })
      .lean()
      .then((shift) => {
        if (!shift) {
          throw new Error("Shift Not Found");
        }
        const remamingDays = daysOfWeek.filter(
          (day) => !shift.workingDay.includes(day)
        );

        return checkForWeekends(newStartDate, newEndDate, remamingDays);
      });

    if (weekendDays) {
      throw new Error(`Your selected date range is not a working day.`);
    }

    if (wfh_group.wfh_group_type === "regular") {
      throw new Error("Features not available for Regular WFH Group");
    }

    if (wfh_group.wfh_group_type === "partial") {
      const dates = getDatesBetween(startDate, endDate);
      const attendanceRecord = await ZkUserRecord.findOne({
        userSn: user.employeeNumber,
        "attendanceByDate.date": { $in: dates },
      })
        .lean()
        .then((record) => {
          if (!record) {
            return [];
          }
          return record.attendanceByDate.filter((record) =>
            dates.includes(record.date)
          );
        });

      if (attendanceRecord.length > 0) {
        attendanceRecord.forEach((record) => {
          switch (record.status) {
            case "absent":
              break;
            case "present":
              throw new Error("You are present today");
            case "WFH":
              throw new Error("You are already on Work From Home");
            case "leave":
              throw new Error("You are on leave today");
            case "holiday":
              throw new Error("You are not allowed to request WFH on holiday");
            case "weekend":
              throw new Error("You are not allowed to request WFH on weekend");
            case "halfdayleave":
              break;
            case "wfhpending":
              throw new Error(
                "You are not allowed to request WFH on WFH-pending"
              );
            default:
              break;
          }
        });
      }

      if (wfh_group.maximumDaysAllowed < total_wfh_applied) {
        throw new Error(
          `You cannot apply for more than the ${wfh_group.maximumDaysAllowed} days.`
        );
      }
    }

    const nepalidate = changeToNepaliDate(startDate);
    const wfhyear = new NepaliDate(nepalidate).getYear();
    const wfhmonth = Nepalimonths[new NepaliDate(nepalidate).getMonth()];

    const wfhdayused = {
      year: wfhyear,
      month: wfhmonth,
      days: 0,
    };

    const applicableToEntry = wfh_group.applicableTo.find(
      (applicable) => applicable.employeeId.toString() === user._id.toString()
    );

    if (applicableToEntry) {
      const existingDayUsedEntry = applicableToEntry.wfhdayused.find(
        (entry) =>
          entry.year === wfhdayused.year && entry.month === wfhdayused.month
      );

      if (!existingDayUsedEntry) {
        applicableToEntry.wfhdayused.push(wfhdayused);
      }

      if (existingDayUsedEntry) {
        if (
          existingDayUsedEntry.days + total_wfh_applied >
          wfh_group.maximumDaysAllowed
        ) {
          throw new Error("Your WFH Balance is not sufficient.");
        }
      }
    }

    await wfh_group.save();
    sendLeaveNotificationTOManager;
    const wfh_request = await WFHRequestRepository.create({
      employeeId: user._id,
      wfh_group_id: wfh_group._id,
      wfh_requestedTo: requestedToEmployee._id,
      startDate: startDate,
      endDate: endDate,
      totalWFHDays: total_wfh_applied,
      status: "pending",
      ...rest,
    });

    const message = `${user.employeeName} has requested for WFH from ${changeToNepaliDate(startDate)} to ${changeToNepaliDate(endDate)}. For more info. please visit the https://hrms.virtuosway.com/`;
    const headingMessage = "WFH Request Notification ";
    setImmediate(async () => {
      try {
        await sendSlackNotification(message, false, [
          requestedToEmployee.email,
        ]);

        await sendLeaveNotificationTOManager(
          requestedToEmployee.email,
          message,
          headingMessage
        );
      } catch (error) {
        console.log(error);
      }
    });

    res.status(201).json({
      success: true,
      message: "WFH Request added successfully",
      wfh_request,
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const getWFHRequest = async (req, res) => {
  let filteroptions = {};
  const { role, page = 1, pageSize = 10, search, status } = req.query;

  if (role === "ADMIN") {
    // Show all WFH requests for admin (no status filter)
  }
  if (role === "MANAGER") {
    // Show all WFH requests sent to manager AND their own requests
    filteroptions.$or = [
      { wfh_requestedTo: new mongoose.Types.ObjectId(req.user.empId) },
      { employeeId: new mongoose.Types.ObjectId(req.user.empId) },
    ];
  }
  if (role === "USER") {
    filteroptions.employeeId = new mongoose.Types.ObjectId(req.user.empId);
    // filteroptions.endDate = { $gte: today };
  }

  // Apply status filter if provided and not "all"
  if (status && status !== "all") {
    filteroptions.status = status;
  }

  const pageNum = parseInt(page);
  const limit = parseInt(pageSize);
  const skip = (pageNum - 1) * limit;

  // Build the aggregation pipeline for better search and pagination
  const pipeline = [];

  // Initial match stage
  if (Object.keys(filteroptions).length > 0) {
    pipeline.push({ $match: filteroptions });
  }

  // Lookup stage for employee population
  pipeline.push({
    $lookup: {
      from: "employees",
      localField: "employeeId",
      foreignField: "_id",
      as: "employeeId",
    },
  });

  // Unwind employee array
  pipeline.push({ $unwind: "$employeeId" });

  // Lookup stage for designation
  pipeline.push({
    $lookup: {
      from: "designations",
      localField: "employeeId.designation",
      foreignField: "_id",
      as: "employeeId.designation",
    },
  });

  // Unwind designation array
  pipeline.push({
    $unwind: { path: "$employeeId.designation", preserveNullAndEmptyArrays: true },
  });

  // Lookup stage for requested to employee
  pipeline.push({
    $lookup: {
      from: "employees",
      localField: "wfh_requestedTo",
      foreignField: "_id",
      as: "wfh_requestedTo",
    },
  });

  // Unwind requested to array
  pipeline.push({
    $unwind: { path: "$wfh_requestedTo", preserveNullAndEmptyArrays: true },
  });

  // Lookup stage for wfh group
  pipeline.push({
    $lookup: {
      from: "wfhgroups",
      localField: "wfh_group_id",
      foreignField: "_id",
      as: "wfh_group_id",
    },
  });

  // Unwind wfh group array
  pipeline.push({
    $unwind: { path: "$wfh_group_id", preserveNullAndEmptyArrays: true },
  });

  // Apply search filter if provided
  if (search) {
    pipeline.push({
      $match: {
        "employeeId.employeeName": { $regex: search, $options: "i" },
      },
    });
  }

  // Facet for getting both data and count
  pipeline.push({
    $facet: {
      data: [{ $sort: { createdAt: -1 } }, { $skip: skip }, { $limit: limit }],
      totalCount: [{ $count: "count" }],
    },
  });

  const [result] = await WFHRequestRepository.aggregate(pipeline);

  const wfh_request = result.data || [];
  const totalCount = result.totalCount[0]?.count || 0;

  // Transform the data to match the expected structure
  const transformedRequests = wfh_request.map((request) => {
    if (
      request.wfh_group_id &&
      request.wfh_group_id.applicableTo &&
      request.employeeId
    ) {
      const matchedApplicable = request.wfh_group_id.applicableTo.filter(
        (applicable) =>
          applicable.employeeId.toString() === request.employeeId._id.toString()
      );

      if (matchedApplicable.length > 0) {
        return {
          ...request,
          wfh_group_id: {
            ...request.wfh_group_id,
            applicableTo: matchedApplicable,
          },
        };
      }
    }
    return request;
  });

  const totalPages = Math.ceil(totalCount / limit);

  res.status(200).json({
    success: true,
    message: "WFH Request fetched successfully",
    data: {
      wfh_request: transformedRequests,
      pagination: {
        currentPage: pageNum,
        pageSize: limit,
        total: totalCount,
        totalPages,
      },
    },
  });
};

const getWFHRequestByEmployeeId = async (req, res) => {
  const { employeeId } = req.params;
  try {
    const wfh_request = await WFHRequestRepository.find({
      employeeId: mongoose.Types.ObjectId(employeeId),
      status: "pending",
    });
    if (!wfh_request) {
      throw new Error("No Data Found");
    }
    res.status(200).json({
      success: true,
      message: "WFH  Request fetched successfully",
      wfh_request,
    });
  } catch (error) {
    res.status(500).json({ success: false, error: error.message });
  }
};

const changeWFHRequestStatus = async (req, res) => {
  const { wfh_request_id, status, note } = req.body;

  try {
    const validatedBy = await Employee.Employee.findOne({
      email: req.user.email,
    });

    if (!validatedBy) {
      throw new Error("Admin/Manager Not Found");
    }

    const wfh_request = await WFHRequestRepository.findById(wfh_request_id);

    if (!wfh_request) {
      throw new Error("WFH Request Not Found");
    }

    const wfh_requested_employee = await Employee.Employee.findById(
      wfh_request.employeeId
    );

    if (!wfh_requested_employee) {
      throw new Error("Employee Not Found");
    }

    const wfh_group = await WFHGroupRepository.findOne({
      _id: mongoose.Types.ObjectId(wfh_request.wfh_group_id),
      "applicableTo.employeeId": mongoose.Types.ObjectId(
        wfh_request.employeeId
      ),
    });

    if (!wfh_group) {
      throw new Error("Employee Not Assigned");
    }
    if (wfh_group.maximumDaysAllowed < wfh_request.totalWFHDays) {
      throw new Error(
        `You cannot apply for more than the ${wfh_group.maximumDaysAllowed} days.`
      );
    }

    const nepalidate = changeToNepaliDate(wfh_request.startDate);
    const wfhyear = new NepaliDate(nepalidate).getYear();
    const wfhmonth = Nepalimonths[new NepaliDate(nepalidate).getMonth()];

    const applicableToEntry = wfh_group.applicableTo.find(
      (applicable) =>
        applicable.employeeId.toString() === wfh_request.employeeId.toString()
    );

    if (!applicableToEntry) {
      throw new Error("Applicable entry not found for the employee.");
    }

    const existingDayUsedEntry = applicableToEntry.wfhdayused.find(
      (entry) => entry.year === wfhyear && entry.month === wfhmonth
    );

    switch (status) {
      case "approved":
        if (existingDayUsedEntry) {
          existingDayUsedEntry.days += wfh_request.totalWFHDays;
          if (existingDayUsedEntry.days > wfh_group.maximumDaysAllowed) {
            throw new Error("Your WFH Balance is not sufficient.");
          }

          const newDates = getDatesBetween(
            wfh_request.startDate,
            wfh_request.endDate
          );

          newDates.forEach((date) => {
            if (!existingDayUsedEntry.dates.includes(date)) {
              existingDayUsedEntry.dates.push(date);
            }
          });
        } else {
          applicableToEntry.wfhdayused.push({
            year: wfhyear,
            month: wfhmonth,
            days: wfh_request.totalWFHDays,
            dates: getDatesBetween(wfh_request.startDate, wfh_request.endDate),
          });
        }

        break;

      case "rejected":
        if (existingDayUsedEntry) {
          existingDayUsedEntry.days -= wfh_request.totalWFHDays;
          existingDayUsedEntry.dates = existingDayUsedEntry.dates.filter(
            (date) =>
              !getDatesBetween(
                wfh_request.startDate,
                wfh_request.endDate
              ).includes(date)
          );

          if (existingDayUsedEntry.days < 0) {
            existingDayUsedEntry.days = 0;
          }
        }
        break;

      default:
        throw new Error("Invalid status");
    }

    wfh_request.status = status;
    wfh_request.note = note;
    wfh_request.validatedBy = validatedBy._id;

    await wfh_group.save();
    await wfh_request.save();

    const message = `Your Work From Home request from ${changeToNepaliDate(wfh_request.startDate)} to ${changeToNepaliDate(wfh_request.endDate)} has been ${status}.`;

    const headingMessage = "WFH Approval Notification";

    setImmediate(async () => {
      try {
        await sendSlackNotification(message, false, [
          wfh_requested_employee.email,
        ]);

        await sendLeaveNotificationTOManager(
          wfh_requested_employee.email,
          message,
          headingMessage
        );
      } catch (error) {
        console.log(error);
      }
    });

    res.status(200).json({
      success: true,
      message: "WFH Request Status changed successfully",
      wfh_request,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateWFHRequest = async (req, res) => {
  const { wfh_request_id } = req.params;
  const { startDate, endDate, wfh_requestedTo, ...rest } = req.body;

  try {
    const wfh_request = await WFHRequestRepository.findById(wfh_request_id);

    if (!wfh_request) {
      throw new Error("WFH Request Not Found");
    }

    if (wfh_request.status !== "pending") {
      throw new Error("Only pending WFH requests can be edited");
    }

    const oldStartDate = moment(wfh_request.startDate).format("YYYY-MM-DD");
    const oldEndDate = moment(wfh_request.endDate).format("YYYY-MM-DD");
    const newStartDate = moment(startDate || wfh_request.startDate).format(
      "YYYY-MM-DD"
    );
    const newEndDate = moment(endDate || wfh_request.endDate).format(
      "YYYY-MM-DD"
    );

    const dateChanged =
      oldStartDate !== newStartDate || oldEndDate !== newEndDate;

    if (dateChanged) {
      const overlapping_wfh_request = await WFHRequestRepository.findOne({
        _id: { $ne: wfh_request_id },
        employeeId: wfh_request.employeeId,
        status: "pending",
        $or: [
          {
            startDate: { $lte: new Date(newEndDate) },
            endDate: { $gte: new Date(newStartDate) },
          },
        ],
      });

      if (overlapping_wfh_request) {
        throw new Error(
          "The updated WFH request dates overlap with an existing request."
        );
      }

      wfh_request.startDate = startDate;
      wfh_request.endDate = endDate;
      wfh_request.totalWFHDays = calculateDifferenceInDays(startDate, endDate);
    }

    wfh_request.wfh_requestedTo = wfh_requestedTo || wfh_request.wfh_requestedTo;
    Object.assign(wfh_request, rest);

    await wfh_request.save();

    if (dateChanged) {
      const user = await Employee.Employee.findById(wfh_request.employeeId);
      const requestedToEmployee = await Employee.Employee.findById(
        wfh_request.wfh_requestedTo
      );
      const message = `${
        user.employeeName
      } has updated the dates for their pending WFH request. New dates: ${changeToNepaliDate(
        wfh_request.startDate
      )} to ${changeToNepaliDate(wfh_request.endDate)}.`;
      const headingMessage = "WFH Request Update Notification";

      setImmediate(async () => {
        try {
          await sendSlackNotification(message, false, [
            requestedToEmployee.email,
          ]);
          await sendLeaveNotificationTOManager(
            requestedToEmployee.email,
            message,
            headingMessage
          );
        } catch (error) {
          console.log(error);
        }
      });
    }

    res.status(200).json({
      success: true,
      message: "WFH Request updated successfully",
      wfh_request,
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

//Utility Functions
async function handleRegularClockInRequest(
  existingRecordIndex,
  date,
  clockTime,
  userSn,
  shift
) {
  let status;
  if (existingRecordIndex.length === 0) {
    status = null;
  } else {
    status = existingRecordIndex[0].status;
  }

  switch (status) {
    case null: {
      const attendanceRecord = createAttendanceRecord(
        {
          entryTime: clockTime,
          exitTime: "-",
          date,
          status: "WFH",
          isholiday: false,
          isabsent: false,
          isweekend: false,
          isOnLeave: false,
        },
        shift
      );

      await saveAttendanceRecord(attendanceRecord, userSn);
      break;
    }
    case "absent": {
      const updaterecord = createAttendanceRecord(
        {
          entryTime: clockTime,
          exitTime: "-",
          date,
          status: "WFH",
          isholiday: false,
          isabsent: false,
          isweekend: false,
          isOnLeave: false,
        },
        shift
      );
      await updateAttendanceRecord(userSn, date, updaterecord);
      break;
    }
    case "present":
      throw new Error("You are already present in the office");
    case "WFH":
      throw new Error("You are on WFH today");
    case "leave":
      throw new Error("You are  on leave today");
    case "holiday":
      throw new Error("You are on holiday today");
    case "weekend":
      throw new Error("You are on weekend today");
    case "halfdayleave": {
      const updaterecordForHalfdayLeave = createAttendanceRecord(
        {
          entryTime: clockTime,
          exitTime: "-",
          date,
          status: "halfdayleave",
          isholiday: false,
          isabsent: false,
          isweekend: false,
          isOnLeave: true,
        },
        shift
      );
      await updateAttendanceRecord(userSn, date, updaterecordForHalfdayLeave);
      break;
    }
    case "wfhpending":
      throw new Error("You have already clocked in. Please wait for approval");
    default:
      break;
  }
}

async function handlePartialClockInRequest(
  existingAttendance,
  wfh_group,
  date,
  clockTime,
  user,
  shift,
  userSn
) {
  const applicableToEntry = wfh_group.applicableTo.find(
    (applicable) => applicable.employeeId.toString() === user._id.toString()
  );

  ///wfh requested month / wfh request year
  const nepalidate = changeToNepaliDate(date);

  const wfhyear = new NepaliDate(nepalidate).getYear();
  const wfhmonth = Nepalimonths[new NepaliDate(nepalidate).getMonth()];

  const existingDayUsedEntry = applicableToEntry.wfhdayused.find(
    (entry) => entry.year === wfhyear && entry.month === wfhmonth
  );
  //

  if (!existingDayUsedEntry) {
    throw new Error("WFH Request Not Found");
  }

  const wfhrequestApproved = existingDayUsedEntry.dates.includes(date);

  if (!wfhrequestApproved) {
    throw new Error("Approved WFH Request Not  Found");
  }

  let status;
  if (existingAttendance.length === 0) {
    status = null;
  } else {
    status = existingAttendance[0].status;
  }

  switch (status) {
    case null: {
      const attendanceRecord = createAttendanceRecord(
        {
          entryTime: clockTime,
          exitTime: "-",
          date,
          status: "WFH",
          isholiday: false,
          isabsent: false,
          isweekend: false,
          isOnLeave: false,
          isValidated: false,
        },
        shift
      );
      await saveAttendanceRecord(attendanceRecord, userSn);
      break;
    }
    case "absent": {
      const updaterecord = createAttendanceRecord(
        {
          entryTime: clockTime,
          exitTime: "-",
          date,
          status: "WFH",
          isholiday: false,
          isabsent: false,
          isweekend: false,
          isOnLeave: false,
        },
        shift
      );
      await updateAttendanceRecord(userSn, date, updaterecord);
      break;
    }
    case "present":
      throw new Error("You are already present in the office");
    case "WFH":
      throw new Error("You are on WFH today");
    case "leave":
      throw new Error("You are  on leave today");
    case "holiday":
      throw new Error("You are on holiday today");
    case "weekend":
      throw new Error("You are on weekend today");
    case "halfdayleave": {
      const updaterecordForHalfdayLeave = createAttendanceRecord(
        {
          entryTime: clockTime,
          exitTime: "-",
          date,
          status: "halfdayleave",
          isholiday: false,
          isabsent: false,
          isweekend: false,
          isOnLeave: true,
        },
        shift
      );
      await updateAttendanceRecord(userSn, date, updaterecordForHalfdayLeave);
      break;
    }
    case "wfhpending":
      throw new Error("You can clock in but function is not yet implemented");
    default:
      break;
  }
}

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
    isValidated,
  } = item;
  let workHour;

  const checkInTime = moment(entryTime, "hh:mm A").format("HH:mm");
  const checkOutTime = moment(exitTime, "hh:mm A").format("HH:mm");

  if (exitTime === "-") {
    workHour = 0;
  } else {
    workHour = moment(checkOutTime, "HH:mm ")
      .diff(moment(checkInTime, "HH:mm"), "hours", true)
      .toFixed(2);
  }

  const standardcheckinTime = moment(shift.startTime, "hh:mm A").format(
    "HH:mm"
  );

  const standardcheckoutTime = moment(shift.endTime, "hh:mm A").format("HH:mm");

  const isLateIn = checkInTime > standardcheckinTime;
  const isEarlyOut = exitTime !== "-" && checkOutTime < standardcheckoutTime;

  return {
    date: date,
    entryTime: entryTime,
    exitTime: entryTime === exitTime ? "-" : exitTime,
    workHour: parseFloat(workHour).toFixed(2),
    morningStatus: isLateIn ? "Late In" : "Timely In",
    eveningStatus:
      exitTime === "-" ? "-" : isEarlyOut ? "Early Out" : "Timely Out",
    holiday: isholiday,
    absent: isabsent,
    weekend: isweekend,
    status: status,
    isOnLeave: isOnLeave,
    isValidated: isValidated,
  };
}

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
      { userSn: userSn },
      {
        $push: {
          attendanceByDate: attendanceRecord,
        },
      },
      { new: true }
    ).exec();
  }
}

async function updateAttendanceRecord(userSn, date, attendanceRecord) {
  await ZkUserRecord.updateOne(
    { "attendanceByDate.date": date, userSn: userSn },
    {
      "attendanceByDate.$": attendanceRecord,
    }
  ).exec();
}
//delete wfh request
const deletependingWFHRequest = async (req, res) => {
  const { wfh_request_id } = req.params;
  try {
    if (!isValidObjectId(wfh_request_id)) {
      throw new Error("WFH Request Not Found. Invalid WFH Request");
    }

    // Get the WFH request
    const wfhRequest = await WFHRequestRepository.findById(wfh_request_id);
    if (!wfhRequest) {
      throw new Error("WFH request not found.");
    }

    // Get the current user from Employee model (consistent with rest of the file)
    const currentUser = await Employee.Employee.findOne({
      email: req.user.email,
    });

    if (!currentUser) {
      throw new Error("User not found");
    }

    // Get user role from User model
    const userModel = require("../../model/Users/userModals");
    const userAccount = await userModel.findOne(
      { email: req.user.email },
      "role"
    );

    // Check if user is admin or manager
    const isAdmin = userAccount && userAccount.role === "ADMIN";
    const isManager = userAccount && userAccount.role === "MANAGER";

    // Authorization logic:
    // - Admins can delete any WFH request
    // - Managers can delete pending requests that were submitted to them
    // - Regular users can delete their own pending requests
    if (!isAdmin) {
      if (wfhRequest.status !== "pending") {
        throw new Error("You can only delete pending WFH requests.");
      }

      // Check if user is the requester OR if manager is the one who received the request
      const isOwnRequest =
        wfhRequest.employeeId.toString() === currentUser._id.toString();
      const isManagerOfRequest =
        isManager &&
        wfhRequest.wfh_requestedTo.toString() === currentUser._id.toString();

      if (!isOwnRequest && !isManagerOfRequest) {
        throw new Error(
          "You can only delete your own WFH requests or requests submitted to you."
        );
      }
    }

    // If we get here, user has permission to delete
    await WFHRequestRepository.findByIdAndDelete(wfh_request_id);

    res.status(200).json({
      success: true,
      message: "WFH request deleted successfully.",
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message:
        error.message || "An error occurred while deleting the WFH request.",
    });
  }
};
const cancelWFHRequest = async (req, res) => {
  const { wfh_request_id } = req.params;
  const { note } = req.body;

  try {
    if (!isValidObjectId(wfh_request_id)) {
      throw new Error("WFH Request Not Found. Invalid WFH Request");
    }

    if (!note || note.trim() === "") {
      return res.status(400).json({
        success: false,
        message: "Cancel note is required",
      });
    }

    const wfhRequest = await WFHRequestRepository.findById(wfh_request_id);
    if (!wfhRequest) {
      throw new Error("WFH request not found.");
    }

    if (wfhRequest.status !== "pending") {
      throw new Error("You can only cancel pending WFH requests.");
    }

    const currentUser = await Employee.Employee.findOne({
      email: req.user.email,
    });

    if (!currentUser) {
      throw new Error("User not found");
    }

    const isOwnRequest =
      wfhRequest.employeeId.toString() === currentUser._id.toString();

    if (!isOwnRequest) {
      throw new Error("You can only cancel your own WFH requests.");
    }

    wfhRequest.status = "cancelled";
    wfhRequest.note = note;
    await wfhRequest.save();

    res.status(200).json({
      success: true,
      message: "WFH request cancelled successfully.",
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: error.message || "An error occurred while cancelling the WFH request.",
    });
  }
};

const adminDeleteWFHRequest = async (req, res) => {
  const { wfh_request_id } = req.params;

  try {
    if (!isValidObjectId(wfh_request_id)) {
      throw new Error("WFH Request Not Found. Invalid WFH Request");
    }

    const wfhRequest = await WFHRequestRepository.findById(wfh_request_id);
    if (!wfhRequest) {
      throw new Error("WFH request not found.");
    }

    if (wfhRequest.status !== "cancelled" && wfhRequest.status !== "rejected") {
      return res.status(400).json({
        success: false,
        message: "Only cancelled or rejected WFH requests can be permanently deleted",
      });
    }

    await WFHRequestRepository.findByIdAndDelete(wfh_request_id);

    res.status(200).json({
      success: true,
      message: "WFH request permanently deleted",
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: error.message || "An error occurred while deleting the WFH request.",
    });
  }
};

module.exports = {
  addWfhRequest,
  changeWFHRequestStatus,
  getWFHRequest,
  getWFHRequestByEmployeeId,
  handleclockinrequest,
  handleclockoutrequest,
  updateAttendanceRecord,
  saveAttendanceRecord,
  createAttendanceRecord,
  deletependingWFHRequest,
  cancelWFHRequest,
  adminDeleteWFHRequest,
  updateWFHRequest,
};
