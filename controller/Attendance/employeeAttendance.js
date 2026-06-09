const { Employee } = require("../../model/Employee/Employee");
const { ZkUserRecord } = require("../../model/Attendance/zkAttendance");
const NepaliDate = require("nepali-date-converter");

const {
  changeToEnglishDate,
  formatDateYYYYMMDDDashed,
  changeToNepaliDate,
  calculateYesterdayWorkHours,
  getWeekStartEnd,
  calculateWorkHoursInRange,
  getLastDateOfMonth,
  thisyear,
  getFirstDateOfMonth,
  thisMonthNumber,
  getYearFromEnglishUTC,
} = require("../../Utils/dateUtils");
const leaveTypeRepository = require("../../model/Leave/leaveType");
const { total_allowed_leave_for_this_months } = require("../../Utils/leave.utils");
const LeaveBalanceService = require("../../service/leave/leaveBalanceService");
const Logger = require("./../../../logger")("employeAttendance.js");
const moment = require("moment");

const updateEmployeeAttendance = async (employees, employeeNumbers) => {
  try {
    if (!employees || !employeeNumbers) {
      const employees = await Employee.find();
      employeeNumbers = employees.map((employee) => employee.employeeNumber);
    }
    await Promise.all(
      employeeNumbers.map(async (employeeNumber) => {
        const userSn = employeeNumber;
        const attendanceRecords = await ZkUserRecord.find({ userSn });

        // Update employee record with attendance record ids
        const employee = await Employee.findOneAndUpdate(
          { employeeNumber },
          { $set: { attendanceRecords } },
          { new: true }
        );
        return {
          employee,
        };
      })
    );
  } catch (err) {
    Logger.printInfo(`Error: ${err.message}`);
  }
};

const getEmployeeRecordWithAttendance = async (req, res) => {
  const { status, date, userSn } = req.query;
  const newStatus = status.split("_").join(" ");
  const empStatus =
    newStatus === "working" || newStatus === "resigned" ? newStatus : "working";

  // Convert date string to Date object for comparison
  const attendanceDate = new Date(date);
  try {
    let pipeline = [
      {
        $lookup: {
          from: "employees",
          localField: "userSn",
          foreignField: "employeeNumber",
          as: "employeeInfo",
        },
      },
      {
        $unwind: "$employeeInfo",
      },
      {
        $match: {
          "employeeInfo.status": empStatus,
        },
      },
      {
        $project: {
          attendanceByDate: {
            $filter: {
              input: "$attendanceByDate",
              as: "record",
              cond: {
                $eq: ["$$record.date", date],
              },
            },
          },
          employedetails: "$employeeInfo",
        },
      },
      {
        $unwind: "$attendanceByDate",
      },
      // Lookup for WFH requests if status is WFH
      {
        $lookup: {
          from: "wfhrequests",
          let: {
            empId: "$employedetails._id",
            attDate: {
              $dateFromString: {
                dateString: "$attendanceByDate.date",
                format: "%Y/%m/%d",
              },
            },
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$employeeId", "$$empId"] },
                    { $lte: ["$startDate", "$$attDate"] },
                    { $gte: ["$endDate", "$$attDate"] },
                    { $eq: ["$status", "approved"] },
                  ],
                },
              },
            },
            {
              $project: {
                reason: 1,
                startDate: 1,
                endDate: 1,
                _id: 0,
              },
            },
            { $limit: 1 },
          ],
          as: "wfhInfo",
        },
      },
      // Lookup for Leave requests if status is leave
      {
        $lookup: {
          from: "leaves",
          let: {
            empId: "$employedetails._id",
            attDate: {
              $dateFromString: {
                dateString: "$attendanceByDate.date",
                format: "%Y/%m/%d",
              },
            },
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$employeeId", "$$empId"] },
                    { $lte: ["$startDate", "$$attDate"] },
                    { $gte: ["$endDate", "$$attDate"] },
                    { $eq: ["$status", "approved"] },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "leavetypes",
                localField: "leaveTypeId",
                foreignField: "_id",
                as: "leaveType",
              },
            },
            {
              $unwind: { path: "$leaveType", preserveNullAndEmptyArrays: true },
            },
            {
              $project: {
                leaveType: "$leaveType.name",
                isHalfLeave: 1,
                startDate: 1,
                endDate: 1,
                _id: 0,
              },
            },
          ],
          as: "leaveInfo",
        },
      },

      {
        $lookup: {
          from: "designations",
          localField: "employedetails.designation",
          foreignField: "_id",
          as: "designation",
        },
      },
      {
        $lookup: {
          from: "projects",
          localField: "employedetails.project",
          foreignField: "_id",
          as: "project",
        },
      },
      {
        $project: {
          _id: 0,
          NAME: "$employedetails.employeeName",
          EID: "$employedetails.employeeNumber",
          DESIGNATION: {
            $let: {
              vars: {
                title: {
                  $cond: {
                    if: {
                      $and: [
                        { $isArray: "$designation" },
                        { $gt: [{ $size: "$designation" }, 0] },
                      ],
                    },
                    then: {
                      $ifNull: [{ $first: "$designation.title" }, "Unknown"],
                    },
                    else: "Unknown",
                  },
                },
                level: { $ifNull: ["$employedetails.designationLevel", 0] },
              },
              in: {
                $concat: [
                  "$$title",
                  {
                    $switch: {
                      branches: [
                        { case: { $eq: ["$$level", 1] }, then: " I" },
                        { case: { $eq: ["$$level", 2] }, then: " II" },
                        { case: { $eq: ["$$level", 3] }, then: " III" },
                        { case: { $eq: ["$$level", 4] }, then: " IV" },
                      ],
                      default: "",
                    },
                  },
                ],
              },
            },
          },
          PROJECT: {
            $cond: {
              if: {
                $and: [
                  { $isArray: "$project" },
                  { $gt: [{ $size: "$project" }, 0] },
                ],
              },
              then: { $ifNull: [{ $first: "$project.name" }, "Unknown"] },
              else: "Unknown",
            },
          },

          DATE: "$attendanceByDate.date",
          STATUS: "$attendanceByDate.status",
          CLOCKIN: "$attendanceByDate.entryTime",
          CLOCKOUT: "$attendanceByDate.exitTime",
          WORKHOUR: "$attendanceByDate.workHour",
          MORNINGSTATUS: "$attendanceByDate.morningStatus",
          EVENINGSTATUS: "$attendanceByDate.eveningStatus",
          ISVALIDATED: "$attendanceByDate.isValidated",
          ISOUTSTATION: "$attendanceByDate.isOutstation",
          ISBULKADDED: "$attendanceByDate.isBulkAdded",
          REMARKS: {
            $cond: {
              if: { $eq: ["$attendanceByDate.status", "WFH"] },
              then: {
                $ifNull: [{ $arrayElemAt: ["$wfhInfo.reason", 0] }, "-"],
              },
              else: {
                $cond: {
                  if: { $eq: ["$attendanceByDate.status", "leave"] },
                  then: {
                    $let: {
                      vars: {
                        leaveItem: { $arrayElemAt: ["$leaveInfo", 0] },
                      },
                      in: {
                        $ifNull: [
                          {
                            $concat: [
                              { $ifNull: ["$$leaveItem.leaveType", ""] },
                              {
                                $cond: [
                                  "$$leaveItem.isHalfLeave",
                                  " (Half Day)",
                                  "",
                                ],
                              },
                            ],
                          },
                          "-",
                        ],
                      },
                    },
                  },
                  else: "",
                },
              },
            },
          },
        },
      },
      {
        $sort: {
          NAME: 1,
        },
      },
    ];
    if (newStatus === "Timely In" || newStatus === "Late In") {
      pipeline.push({
        $match: {
          MORNINGSTATUS: newStatus,
        },
      });
    }
    if (newStatus === "Early Out" || status === "Timely Out") {
      pipeline.push({
        $match: {
          MORNINGSTATUS: newStatus,
        },
      });
    }
    if (
      [
        "absent",
        "present",
        "WFH",
        "leave",
        "holiday",
        "weekend",
        "wfhpending",
      ].includes(newStatus)
    ) {
      pipeline.push({
        $match: {
          STATUS: newStatus,
        },
      });
    }

    if (userSn && userSn !== "undefined") {
      const employee = await Employee.findOne(
        { employeeNumber: userSn, status: "working" },
        { project: 1 }
      ).populate("project", "name id");

      if (employee && employee.project && employee.project.name) {
        pipeline.push({
          $match: {
            PROJECT: employee.project.name,
          },
        });
      }
    }

    const data = await ZkUserRecord.aggregate(pipeline).exec();
    return res.status(200).json({
      success: true,
      data: data,
      message: "Attendance Fetched Successfull",
    });
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ success: false, message: "Server error", err });
  }
};

const getTotalWorkHourofEmployee = async (req, res) => {
  try {
    const employee = await Employee.findById(req.params.id).populate(
      "attendanceRecords"
    );
    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }
    const totalWorkHour = employee.attendanceRecords
      .reduce((acc, attendanceRecord) => {
        return (
          acc +
          attendanceRecord.attendanceByDate.reduce((acc, attendanceByDate) => {
            if (!attendanceByDate.absent && !attendanceByDate.holiday) {
              return acc + parseFloat(attendanceByDate.workHour);
            }
            return acc;
          }, 0)
        );
      }, 0)
      .toFixed(2);
    res.status(200).json({
      _id: employee._id,
      Name: employee.employeeName,
      userSn: employee.employeeNumber,
      totalWorkHour,
    });
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: "Server error" });
  }
};

const getWorkHoursofEmployee = async (req, res) => {
  try {
    const employee = await Employee.findOne({
      employeeNumber: req.params.id,
    }).lean();
    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }
    const attendance = await ZkUserRecord.findOne({
      userSn: employee.employeeNumber,
    }).lean();
    if (attendance) {
      attendance.attendanceByDate = attendance.attendanceByDate.sort(
        (a, b) => new Date(a.date) - new Date(b.date)
      );
    }

    const yesterdayWorkHour = calculateYesterdayWorkHours(
      attendance.attendanceByDate
    );
    const weekWorkHour = calculateWorkHoursInRange(
      attendance.attendanceByDate,
      getWeekStartEnd().start,
      getWeekStartEnd().end
    );

    const endDateofMonth = changeToEnglishDate(
      getLastDateOfMonth(thisyear, thisMonthNumber)
    );
    const startDateofMonth = changeToEnglishDate(
      getFirstDateOfMonth(thisyear, thisMonthNumber)
    );

    const monthWorkHour = calculateWorkHoursInRange(
      attendance.attendanceByDate,
      startDateofMonth,
      endDateofMonth
    );

    const length = attendance.attendanceByDate.length;

    if (length < 1) {
      throw new Error("attendance Not found");
    }

    const startDateofAttendanceRecords = attendance.attendanceByDate[0].date;

    const endDateofAttendanceRecords =
      attendance.attendanceByDate[length - 1].date;

    const totalWorkHour = calculateWorkHoursInRange(
      attendance.attendanceByDate,
      startDateofAttendanceRecords,
      endDateofAttendanceRecords
    );

    let balanceOfThisMonth = 0;
    try {
      const leaveTypes = await leaveTypeRepository.find({
        applicableTo: { $elemMatch: { employeeId: employee._id } },
      });

      for (const lt of leaveTypes) {
        const allocation = lt.applicableTo.find((a) =>
          a.employeeId.equals(employee._id)
        );
        if (allocation) {
          // SSOT: Use LeaveBalance collection data for Annual/Sick
          const ssot = await LeaveBalanceService.getSSOTBalance(employee._id, lt._id, new Date());
          const remainingLeave = ssot ? ssot.remainingTotal : allocation.remainingLeave;

          if (lt.proportionate && allocation.effectiveDate) {
            try {
              const usable = total_allowed_leave_for_this_months(
                allocation.effectiveDate,
                lt.leaveUnit,
                remainingLeave
              );
              balanceOfThisMonth += usable > 0 ? usable : 0;
            } catch (error) {
              console.error(`[employeeAttendance] Error calculating pro-rata for ${employee.employeeName} (${lt.name}):`, error.message);
              // Fallback to remaining if pro-rata fails (better than 0)
              balanceOfThisMonth += remainingLeave;
            }
          } else {
            balanceOfThisMonth += remainingLeave;
          }
        }
      }
    } catch (e) {
      Logger.printError("Error calculating leave balance: " + e.message, req);
    }

    // Get today's status
    const todayDate = formatDateYYYYMMDDDashed(new Date());
    const todayAttendance = attendance.attendanceByDate.find(
      record => record.date === todayDate
    );

    let todayStatus = "Not Available";
    if (todayAttendance) {
      const status = todayAttendance.status;
      const morningStatus = todayAttendance.morningStatus;
      const eveningStatus = todayAttendance.eveningStatus;

      if (status === "present") {
        todayStatus = "Present";
      } else if (status === "WFH") {
        todayStatus = "Work From Home";
      } else if (status === "leave") {
        if (morningStatus === "Half Day" || eveningStatus === "Half Day") {
          todayStatus = "Half Day Leave";
        } else {
          todayStatus = "Leave";
        }
      } else if (status === "absent") {
        todayStatus = "Absent";
      } else if (status === "weekend") {
        todayStatus = "Weekend";
      } else if (status === "holiday") {
        todayStatus = "Holiday";
      }
    }

    let totalExcessLeave = 0;
    try {
      const currentBSYear = new NepaliDate().getYear();
      const LeaveBalance = require("../../model/Leave/leaveBalance");
      const ssotRecords = await LeaveBalance.find({ employeeId: employee._id, year: currentBSYear });
      totalExcessLeave = ssotRecords.reduce((sum, r) => sum + (r.excessEarned || 0), 0);
    } catch (e) {
      console.error("Error fetching excess leave for dashboard", e);
    }

    res.status(200).json({
      _id: employee._id,
      Name: employee.employeeName,
      userSn: employee.employeeNumber,
      yesterdayWorkHour,
      weekWorkHour,
      monthWorkHour,
      totalWorkHour,
      MonthLeaveBalance: balanceOfThisMonth.toFixed(2),
      TotalExcessLeave: totalExcessLeave.toFixed(2),
      todayStatus,
    });
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: "Server error" });
  }
};

const getSingleEmployeeRecordWithAttendance = async (req, res) => {
  try {
    const { id } = req.params;
    const employee = await Employee.findById(id)
      .populate("attendanceRecords")
      .sort({ employeeName: 1 });

    if (!employee) {
      return res.status(404).json({ message: "Employee not found" });
    }

    res.status(200).json(employee);
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: "Server error" });
  }
};

const getAttendanceByDate = async (req, res) => {
  try {
    const { userSn, date } = req.query;
    const result = await ZkUserRecord.aggregate([
      { $match: { userSn: parseInt(userSn) } },
      {
        $project: {
          attendanceByDate: {
            $filter: {
              input: "$attendanceByDate",
              as: "record",
              cond: { $eq: ["$$record.date", date] },
            },
          },
        },
      },
      { $unwind: "$attendanceByDate" },
    ]).exec();

    res.status(200).json(result);
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: "Server error" });
  }
};

const getAttendanceByDateRange = async (req, res) => {
  try {
    const { userSn, startDate, endDate } = req.query;

    // Enhanced validation for userSn parameter
    if (
      !userSn ||
      userSn === "undefined" ||
      userSn === "null" ||
      userSn === ""
    ) {
      return res.status(400).json({
        success: false,
        message: "Employee ID or Number is required",
        details: "The userSn parameter is missing or empty",
      });
    }

    // Check if userSn is a valid MongoDB ID (24 hex characters)
    const isMongoObjId = /^[0-9a-fA-F]{24}$/.test(userSn);

    // Check if userSn is a valid employee number (numeric string)
    const isEmployeeNumber =
      !isNaN(parseInt(userSn)) &&
      isFinite(parseInt(userSn)) &&
      String(parseInt(userSn)) === userSn.trim();

    if (!isMongoObjId && !isEmployeeNumber) {
      return res.status(400).json({
        success: false,
        message: "Invalid Employee ID or Number format",
        details:
          "Please provide a valid MongoDB ID (24 characters) or Employee Number (numeric)",
        providedValue: userSn,
      });
    }

    if (!startDate || !endDate) {
      return res.status(400).json({
        success: false,
        message: "Missing required parameters",
        details: "Both startDate and endDate are required",
      });
    }

    if (startDate.includes("undefined") || endDate.includes("undefined") || startDate.includes("null") || endDate.includes("null")) {
      return res.status(400).json({
        success: false,
        message: "Invalid date parameters",
        details: "The date parameters contain invalid literal values ('undefined' or 'null')",
      });
    }

    const englishstartDate = formatDateYYYYMMDDDashed(
      changeToEnglishDate(startDate)
    );
    const englishendDate = formatDateYYYYMMDDDashed(
      changeToEnglishDate(endDate)
    );

    const totaldays =
      moment(changeToEnglishDate(endDate)).diff(
        changeToEnglishDate(startDate),
        "days"
      ) + 1;
    let TotalWorkedHours = 0;
    let TotalPresentDays = 0;
    let holidayCount = 0;
    let weekEnd = 0;
    let leavecount = 0;
    let absent = 0;
    let lateInCount = 0;
    let earlyOutCount = 0;

    // Check if userSn is a valid MongoDB ID (24 hex characters)
    const isMongoId = /^[0-9a-fA-F]{24}$/.test(userSn);

    // Find user by _id or employeeNumber
    let userDetails;
    try {
      userDetails = isMongoObjId
        ? await Employee.findById(userSn)
        : await Employee.findOne({ employeeNumber: parseInt(userSn) });
    } catch (err) {
      Logger.printError(err, req);

      // Handle specific error types
      if (err.name === 'CastError') {
        return res.status(400).json({
          success: false,
          message: "Invalid employee ID or number format",
          details: "Please provide a valid MongoDB ID (24 characters) or Employee Number (numeric)",
          error: err.message
        });
      } else if (err.name === 'ValidationError') {
        return res.status(400).json({
          success: false,
          message: "Validation error",
          details: err.message,
          error: err.message
        });
      } else if (err.name === 'TypeError' && err.message.includes('Cannot read')) {
        return res.status(400).json({
          success: false,
          message: "Invalid request parameters",
          details: "Required parameters are missing or in incorrect format",
          error: err.message
        });
      }

      // Default error response
      res.status(500).json({
        success: false,
        message: "Internal server error",
        error: process.env.NODE_ENV === 'development' ? err.message : undefined
      });
    }

    if (!userDetails) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    const employeeNumber = userDetails.employeeNumber;

    const result = await ZkUserRecord.aggregate([
      { $match: { userSn: employeeNumber } },
      {
        $lookup: {
          from: "employees",
          localField: "userSn",
          foreignField: "employeeNumber",
          as: "employeeInfo",
        },
      },
      { $unwind: "$employeeInfo" },
      {
        $project: {
          attendanceByDate: {
            $filter: {
              input: "$attendanceByDate",
              as: "record",
              cond: {
                $and: [
                  { $gte: ["$$record.date", englishstartDate] },
                  { $lte: ["$$record.date", englishendDate] },
                ],
              },
            },
          },
          employeeId: "$employeeInfo._id",
        },
      },
      { $unwind: "$attendanceByDate" },
      // Add WFH and Leave lookups
      {
        $lookup: {
          from: "wfhrequests",
          let: {
            empId: "$employeeId",
            attDate: {
              $dateFromString: {
                dateString: "$attendanceByDate.date",
                format: "%Y/%m/%d",
              },
            },
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$employeeId", "$$empId"] },
                    { $lte: ["$startDate", "$$attDate"] },
                    { $gte: ["$endDate", "$$attDate"] },
                    { $eq: ["$status", "approved"] },
                  ],
                },
              },
            },
            {
              $project: {
                reason: 1,
                _id: 0,
              },
            },
            { $limit: 1 },
          ],
          as: "wfhInfo",
        },
      },
      {
        $lookup: {
          from: "leaves",
          let: {
            empId: "$employeeId",
            attDate: {
              $dateFromString: {
                dateString: "$attendanceByDate.date",
                format: "%Y/%m/%d",
              },
            },
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$employeeId", "$$empId"] },
                    { $lte: ["$startDate", "$$attDate"] },
                    { $gte: ["$endDate", "$$attDate"] },
                    { $eq: ["$status", "approved"] },
                  ],
                },
              },
            },
            {
              $lookup: {
                from: "leavetypes",
                localField: "leaveTypeId",
                foreignField: "_id",
                as: "leaveType",
              },
            },
            {
              $unwind: { path: "$leaveType", preserveNullAndEmptyArrays: true },
            },
            {
              $project: {
                leaveType: "$leaveType.name",
                isHalfLeave: 1,
                _id: 0,
              },
            },
          ],
          as: "leaveInfo",
        },
      },
      {
        $addFields: {
          "attendanceByDate.remarks": {
            $cond: {
              if: { $eq: ["$attendanceByDate.status", "WFH"] },
              then: {
                $ifNull: [{ $arrayElemAt: ["$wfhInfo.reason", 0] }, "-"],
              },
              else: {
                $cond: {
                  if: { $eq: ["$attendanceByDate.status", "leave"] },
                  then: {
                    $let: {
                      vars: {
                        leaveItem: { $arrayElemAt: ["$leaveInfo", 0] },
                      },
                      in: {
                        $ifNull: [
                          {
                            $concat: [
                              { $ifNull: ["$$leaveItem.leaveType", ""] },
                              {
                                $cond: [
                                  {
                                    $ifNull: ["$$leaveItem.isHalfLeave", false],
                                  },
                                  " (Half Day)",
                                  "",
                                ],
                              },
                            ],
                          },
                          "-",
                        ],
                      },
                    },
                  },
                  else: "",
                },
              },
            },
          },
        },
      },
      {
        $project: {
          attendanceByDate: 1,
          _id: 0,
        },
      },
      { $sort: { "attendanceByDate.date": 1 } },
    ]).exec();
    // Helper functions for time calculation
    const timeToMinutes = (timeStr) => {
      if (!timeStr || typeof timeStr !== "string") return null;
      const m = moment(timeStr, ["HH:mm", "hh:mm A", "h:mm A"]);
      if (!m.isValid()) return null;
      return m.hours() * 60 + m.minutes();
    };

    const minutesToTime = (minutes) => {
      if (minutes === null || isNaN(minutes)) return null;
      const h = Math.floor(minutes / 60);
      const m = Math.round(minutes % 60);
      return moment().startOf("day").add(h, "hours").add(m, "minutes").format("hh:mm A");
    };

    const monthlyStats = {};
    const nepaliMonths = [
      "Baisakh",
      "Jestha",
      "Asar",
      "Shrawan",
      "Bhadra",
      "Aswin",
      "Kartik",
      "Mangsir",
      "Poush",
      "Magh",
      "Falgun",
      "Chaitra",
    ];

    result.forEach((attendance) => {
      const nepaliDate = changeToNepaliDate(attendance.attendanceByDate.date);
      attendance.attendanceByDate.date = nepaliDate;
      const workHour = attendance.attendanceByDate.workHour;

      // Monthly Summary Logic
      const [year, month] = nepaliDate.split("-").map(Number);
      const monthName = nepaliMonths[month - 1] || `Month ${month}`;
      const monthKey = `${year}-${String(month).padStart(2, "0")}`;

      if (!monthlyStats[monthKey]) {
        monthlyStats[monthKey] = {
          label: `${monthName} ${year}`,
          present: 0,
          absent: 0,
          leave: 0,
          wfh: 0,
          totalInMinutes: 0,
          inCount: 0,
          totalOutMinutes: 0,
          outCount: 0,
        };
      }

      const mStat = monthlyStats[monthKey];
      const status = attendance.attendanceByDate.status;
      const entryTime = attendance.attendanceByDate.entryTime;
      const exitTime = attendance.attendanceByDate.exitTime;

      // Update monthly counts
      if (status === "present") mStat.present++;
      else if (status === "WFH") mStat.wfh++;
      else if (status === "absent") mStat.absent++;
      else if (status === "leave") mStat.leave++;

      // Update monthly time stats
      const inMin = timeToMinutes(entryTime);
      if (inMin !== null) {
        mStat.totalInMinutes += inMin;
        mStat.inCount++;
      }

      const outMin = timeToMinutes(exitTime);
      if (outMin !== null) {
        mStat.totalOutMinutes += outMin;
        mStat.outCount++;
      }

      if (workHour === "Weekend") {
        TotalWorkedHours += 0;
      } else {
        TotalWorkedHours += Number(workHour);
      }

      // const status = attendance.attendanceByDate.status; // status already declared
      const morningStatus = attendance.attendanceByDate.morningStatus;
      const eveningStatus = attendance.attendanceByDate.eveningStatus;

      if (status === "present" || status === "WFH") {
        TotalPresentDays++;
      }
      if (status === "weekend") {
        weekEnd++;
      }
      if (status === "absent") {
        absent++;
      }
      if (status === "leave") {
        leavecount++;
      }
      if (status === "holiday") {
        holidayCount++;
      }
      if (morningStatus === "Late In") {
        lateInCount++;
      }
      if (eveningStatus === "Early Out") {
        earlyOutCount++;
      }
    });

    // Process monthly summary
    const monthlySummary = Object.keys(monthlyStats)
      .sort()
      .map((key) => {
        const stat = monthlyStats[key];
        return {
          month: stat.label,
          present: stat.present,
          absent: stat.absent,
          leave: stat.leave,
          wfh: stat.wfh,
          averageClockInTime:
            stat.inCount > 0
              ? minutesToTime(stat.totalInMinutes / stat.inCount)
              : "-",
          averageClockOutTime:
            stat.outCount > 0
              ? minutesToTime(stat.totalOutMinutes / stat.outCount)
              : "-",
        };
      });

    if (!userDetails) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    const employeeName = userDetails.employeeName;
    res.status(200).json({
      success: true,
      employeeName,
      TotalWorkedHours: TotalWorkedHours.toFixed(2),
      TotalWorkingDays: totaldays.toFixed(2),
      TotalPresentDays: TotalPresentDays.toFixed(2),
      result: result,
      holidayCount: holidayCount.toFixed(2),
      weekend: weekEnd.toFixed(2),
      leavecount: leavecount.toFixed(2),
      absent: absent.toFixed(2),
      lateInCount,
      earlyOutCount,
      monthlySummary,
    });
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: "Server error" });
  }
};

const getAttendanceByDateRangeAllEmployee = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;

    const result = await ZkUserRecord.aggregate([
      {
        $project: {
          userSn: 1,
          attendanceByDate: {
            $filter: {
              input: "$attendanceByDate",
              as: "record",
              cond: {
                $and: [
                  { $gte: ["$$record.date", startDate] },
                  { $lte: ["$$record.date", endDate] },
                ],
              },
            },
          },
        },
      },
      { $unwind: "$attendanceByDate" },
      {
        $group: {
          _id: "$userSn",
          attendanceByDate: { $push: "$attendanceByDate" },
        },
      },
    ]).exec();
    const userSns = result.map((attendance) => attendance._id);

    const userDetails = await Employee.find({
      employeeNumber: { $in: userSns },
    });

    const userSnToNameMap = {};
    userDetails.forEach((user) => {
      userSnToNameMap[user.employeeNumber] = user.employeeName;
    });
    result.forEach((attendance) => {
      const workHour = attendance?.attendanceByDate?.reduce((total, record) => {
        return total + parseFloat(record.workHour || 0);
      }, 0);
      let TotalWorkingHours = 0;
      if (workHour === "Weekend") {
        TotalWorkingHours += 0;
      } else {
        TotalWorkingHours += Number(workHour);
      }

      attendance.employeeName = userSnToNameMap?.[attendance._id];
      attendance.workHour = workHour;
      attendance.TotalWorkingHours = TotalWorkingHours.toFixed(2);
    });

    res.status(200).json({
      result,
    });
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: "Server error" });
  }
};
const getAllUserAttendanceByDateRange = async (req, res) => {
  try {
    const { startDate, endDate } = req.query;
    const result = await ZkUserRecord.aggregate([
      {
        $project: {
          attendanceByDate: {
            $filter: {
              input: "$attendanceByDate",
              as: "record",
              cond: {
                $and: [
                  { $gte: ["$$record.date", startDate] },
                  { $lte: ["$$record.date", endDate] },
                  { $eq: ["$$record.absent", true] },
                  { $eq: ["$$record.holiday", false] },
                ],
              },
            },
          },
        },
      },
      { $unwind: "$attendanceByDate" },
    ]).exec();

    res.status(200).json({ ...result });
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: "Server error" });
  }
};

const getAttendanceByMonth = async (req, res) => {
  try {
    const userSn = 3;
    const year = 2023;
    const month = 1;

    const result = await ZkUserRecord.aggregate([
      { $match: { userSn: userSn } },
      {
        $project: {
          attendanceByDate: {
            $filter: {
              input: "$attendanceByDate",
              as: "attendance",
              cond: {
                $and: [
                  {
                    $eq: [
                      {
                        $year: {
                          $dateFromString: {
                            dateString: "$$attendance.date",
                          },
                        },
                      },
                      year,
                    ],
                  },
                  {
                    $eq: [
                      {
                        $month: {
                          $dateFromString: {
                            dateString: "$$attendance.date",
                          },
                        },
                      },
                      month,
                    ],
                  },
                ],
              },
            },
          },
        },
      },
    ]).exec();

    res.status(200).json(result);
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: "Server error" });
  }
};

module.exports = {
  updateEmployeeAttendance,
  getEmployeeRecordWithAttendance,
  getTotalWorkHourofEmployee,
  getAttendanceByDate,
  getAttendanceByDateRange,
  getAllUserAttendanceByDateRange,
  getAttendanceByMonth,
  getSingleEmployeeRecordWithAttendance,
  getWorkHoursofEmployee,
  getAttendanceByDateRangeAllEmployee,
};
