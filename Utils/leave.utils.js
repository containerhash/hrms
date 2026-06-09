const mongoose = require("mongoose");
const leaveRepository = require("../model/Leave/leaves");
const NepaliDate = require("nepali-date-converter");
const moment = require("moment/moment");
const leaveTypeRepository = require("../model/Leave/leaveType");
const { Employee } = require("./../model/Employee/Employee");
const {
  formatDateYYYYMMDDDashed,
  formatDateYYYYMMDD,
  changeToNepaliDate,
  calculateRemainingMonthsInYear,
  calculatePropertionateLeave,
} = require("./dateUtils");
const { ZkUserRecord } = require("./../model/Attendance/zkAttendance");
// const { isWeekend } = require("./../../migration/update_weekend_for_today");
const { isDateHoliday, get_holiday_date } = require("./holiday.utils");

const CalculateTotalPreviousLeave = async (employeeId, leaveTypeId) => {
  let TotalPreviousLeave = 0;
  const PreviousLeave = await leaveRepository
    .find({
      employeeId: mongoose.Types.ObjectId(employeeId),
      leaveTypeId: mongoose.Types.ObjectId(leaveTypeId),
      status: "approved",
    })
    .lean();

  if (PreviousLeave.length > 0) {
    TotalPreviousLeave = PreviousLeave.reduce(
      (total, leave) => total + leave.totalLeaveDays,
      0
    );
  }
  return Math.floor(TotalPreviousLeave);
};

const ApprovedLeaveForEmployee = async (employeeid) => {
  return await leaveRepository
    .find({
      status: "approved",
      employeeId: mongoose.Types.ObjectId(employeeid),
    })
    .lean();
};

const isLeaveOverlap = async (employeeId, newStartDate, newEndDate, excludeLeaveId = null) => {
  try {
    const allExistingLeaves = await ApprovedLeaveForEmployee(employeeId);
    // Exclude auto-created weekend bridge leaves from overlap checking,
    // so they do not block standard leaves that might partially overlay them or vice versa.
    let existingLeaves = allExistingLeaves.filter(leave => !leave.isWeekendBridge);

    if (excludeLeaveId) {
      existingLeaves = existingLeaves.filter(leave => leave._id.toString() !== excludeLeaveId.toString());
    }

    const startDate = new Date(newStartDate);
    const endDate = new Date(newEndDate);

    for (const leave of existingLeaves) {
      const leaveStartDate = new Date(leave.startDate);
      const leaveEndDate = new Date(leave.endDate);

      if (
        (startDate >= leaveStartDate && startDate <= leaveEndDate) ||
        (endDate >= leaveStartDate && endDate <= leaveEndDate) ||
        (leaveStartDate >= startDate && leaveEndDate <= endDate)
      ) {
        return true;
      }
    }
    return false;
  } catch (error) {
    console.error("Error occurred while checking leave overlap:", error);
    return false;
  }
};

const calculateDifferenceInMonths = (startDateStr, endDateStr) => {
  const startDate = new NepaliDate(startDateStr);
  const endDate = new NepaliDate(endDateStr);
  const startYear = startDate.getYear();
  const endYear = endDate.getYear();
  const startMonth = startDate.getMonth();
  const endMonth = endDate.getMonth();
  let differenceInMonths = (endYear - startYear) * 12 + (endMonth - startMonth);

  return differenceInMonths;
};

const calculateDifferenceInDays = (startDateStr, endDateStr) => {
  const startDate = new Date(startDateStr);
  const endDate = new Date(endDateStr);
  const differenceInMs = endDate.getTime() - startDate.getTime();
  const differenceInDays =
    Math.ceil(differenceInMs / (1000 * 60 * 60 * 24)) + 1;
  return Math.floor(differenceInDays);
};

const LeaveTypeWithAssignedToEmpObject = async (leaveTypeId, employeeId) => {
  return await leaveTypeRepository
    .aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(leaveTypeId),
          "applicableTo.employeeId": mongoose.Types.ObjectId(employeeId),
        },
      },
      {
        $addFields: {
          applicableTo: {
            $filter: {
              input: "$applicableTo",
              as: "applicable",
              cond: {
                $eq: [
                  "$$applicable.employeeId",
                  mongoose.Types.ObjectId(employeeId),
                ],
              },
            },
          },
        },
      },
    ])
    .exec();
};

const isLeaveActivationAllowed = (TotalMonths, effectiveDate) => {
  const dayOfMonth = moment(effectiveDate).date();
  const isBetween1And15 = dayOfMonth >= 1 && dayOfMonth <= 15;
  return isBetween1And15;
};

const getLeave_count = async (startDate, endDate, userSn) => {
  const pipeline = [
    {
      $match: {
        employeeId: mongoose.Types.ObjectId(userSn),
        status: "approved",
      },
    },
    {
      $match: {
        $or: [
          {
            startDate: {
              $gte: new Date(startDate),
              $lte: new Date(endDate),
            },
          },
          {
            endDate: {
              $gte: new Date(startDate),
              $lte: new Date(endDate),
            },
          },
          {
            $and: [
              {
                startDate: {
                  $lte: new Date(startDate),
                },
              },
              {
                endDate: {
                  $gte: new Date(endDate),
                },
              },
            ],
          },
        ],
      },
    },
    {
      $lookup: {
        from: "leavetypes",
        localField: "leaveTypeId",
        foreignField: "_id",
        as: "leavetype",
      },
    },
    {
      $unwind: "$leavetype",
    },
    {
      $project: {
        leaveDates: {
          $map: {
            input: {
              $range: [
                0,
                {
                  $add: [
                    {
                      $divide: [
                        {
                          $subtract: ["$endDate", "$startDate"],
                        },
                        86400000,
                      ],
                    },
                    1,
                  ],
                },
              ],
            },
            as: "days",
            in: {
              $add: [
                "$startDate",
                {
                  $multiply: ["$$days", 86400000],
                },
              ],
            },
          },
        },
        leavetypeName: "$leavetype.name",
        isHalfLeave: 1, // Include isHalfLeave in the projection
      },
    },
    {
      $project: {
        formattedLeaveDates: {
          $map: {
            input: "$leaveDates",
            as: "date",
            in: {
              $dateToString: {
                format: "%Y/%m/%d",
                date: "$$date",
              },
            },
          },
        },
        leavetypeName: 1,
        isHalfLeave: 1, // Include isHalfLeave in the projection
      },
    },
    {
      $unwind: "$formattedLeaveDates",
    },
    {
      $group: {
        _id: {
          leavetypeName: "$leavetypeName",
          formattedLeaveDate: "$formattedLeaveDates",
        },
        totalDays: {
          $sum: {
            $cond: [{ $eq: ["$isHalfLeave", true] }, 0.5, 1],
          },
        },
      },
    },
    {
      $group: {
        _id: "$_id.leavetypeName",
        leavecount: { $sum: "$totalDays" },
      },
    },
    {
      $project: {
        leavetypeName: "$_id",
        leavecount: 1,
        _id: 0,
      },
    },
  ];

  const leavecount = await leaveRepository.aggregate(pipeline).exec();
  return leavecount;
};

const getDatesBetween = (startDate, endDate) => {
  startDate = new Date(startDate);
  endDate = new Date(endDate);
  const dates = [];
  for (
    let date = new Date(startDate);
    date <= endDate;
    date.setDate(date.getDate() + 1)
  ) {
    dates.push(formatDateYYYYMMDDDashed(date));
  }

  return dates;
};

const total_allowed_leave_for_this_months = (
  effectiveDate,
  leaveUnit,
  remainingLeave,
  previousYearAccumulatedLeave
) => {
  const currentNepaliDate = new NepaliDate();
  const currentMonth = currentNepaliDate.getMonth() + 1; // 1-indexed (1 for Baisakh)
  
  const remainingMonthsInYear = 12 - currentMonth;
  const remainingPropertinateLeave = (leaveUnit / 12) * remainingMonthsInYear;

  const totalallowedLeaveForthismonths = remainingLeave - remainingPropertinateLeave;
  return parseFloat(totalallowedLeaveForthismonths.toFixed(2));
};

const propertinateBalanceOfThisYear = (effectiveDate, leaveUnit) => {
  const propertinateMonths = calculateRemainingMonthsInYear(effectiveDate);
  return calculatePropertionateLeave(propertinateMonths, leaveUnit);
};

const update_leave_for_attendance = async (leaveData) => {
  const leaveName = leaveData.leaveType ?? ""; // Ensure leaveName is always a string
  console.log(`Updating attendance for leave "${leaveName}"`);

  const employee = await Employee.findById(leaveData.employeeId);
  if (!employee) {
    console.error(`Employee not found for ID: ${leaveData.employeeId}`);
    return;
  }

  const userSn = employee.employeeNumber;
  const dates = getDatesBetween(leaveData.startDate, leaveData.endDate);
  console.log(`Processing leave for user ${userSn} on dates:`, dates);

  for (const date of dates) {
    console.log(`Checking attendance for user ${userSn} on ${date}`);

    const attendanceRecord = await ZkUserRecord.findOne({
      userSn: userSn,
      "attendanceByDate.date": date,
    });

    if (attendanceRecord) {
      // Find the specific attendance entry for this date
      const attendanceEntry = attendanceRecord.attendanceByDate.find(
        (record) => record.date === date
      );

      if (attendanceEntry) {
        const attendanceStatus = attendanceEntry.status;
        console.log(`Current status: ${attendanceStatus}`);

        // Update the existing attendance entry
        await ZkUserRecord.updateOne(
          { userSn: userSn, "attendanceByDate.date": date },
          {
            $set: {
              "attendanceByDate.$.status": leaveData.isHalfLeave
                ? "halfdayleave"
                : "leave",
              "attendanceByDate.$.holiday": false,
              "attendanceByDate.$.absent": false,
              "attendanceByDate.$.weekend": false,
              "attendanceByDate.$.isOnLeave": true,
              "attendanceByDate.$.remarks": leaveName, // Set the correct leave name
            },
          }
        );

        console.log(`Updated attendance for user ${userSn} on ${date}`);
      } else {
        console.warn(
          `No matching date entry found in attendanceByDate for ${date}`
        );
      }
    } else {
      // Ensure the document exists
      await ZkUserRecord.updateOne(
        { userSn: userSn },
        { $setOnInsert: { attendanceByDate: [] } }, // Prevents issues if attendanceByDate is missing
        { upsert: true }
      );

      // Only push a new record if it doesn't exist
      await ZkUserRecord.updateOne(
        {
          userSn: userSn,
          "attendanceByDate.date": { $ne: date }, // Ensure no duplicate entry
        },
        {
          $push: {
            attendanceByDate: {
              date: date,
              entryTime: "",
              exitTime: "",
              workHour: "",
              morningStatus: "",
              eveningStatus: "",
              holiday: false,
              absent: false,
              weekend: false,
              status: leaveData.isHalfLeave ? "halfdayleave" : "leave",
              isOnLeave: true,
              remarks: leaveName, // Set correct leave name
            },
          },
        }
      );

      console.log(`Created new leave record for user ${userSn} on ${date}`);
    }
  }
};

const remove_attendance_for_rejected_leave = async (leaveData) => {
  const employee = await Employee.findById(leaveData.employeeId);
  const userSn = employee.employeeNumber;
  const dates = getDatesBetween(leaveData.startDate, leaveData.endDate);

  for (const date of dates) {
    const attendanceRecord = await ZkUserRecord.findOne({
      "attendanceByDate.date": date,
      userSn: userSn,
    });

    if (attendanceRecord) {
      const attendanceEntry = attendanceRecord.attendanceByDate.find(
        (record) => record.date === date
      );

      if (
        attendanceEntry &&
        (attendanceEntry.status === "leave" ||
          attendanceEntry.status === "halfdayleave")
      ) {
        const currentDate = moment();
        const targetDate = moment(date, "YYYY/MM/DD");
        const { isWeekend } = require("./../../migration/update_weekend_for_today");
        const weekend = await isWeekend(date, userSn);
        const isHolidayToday =
          (await get_holiday_date(date, employee.gender)) || [];
        const futureleave = targetDate.isAfter(currentDate);
        const holidayName =
          isHolidayToday.length > 0 ? isHolidayToday[0].holidayName : "";

        if (isHolidayToday && isHolidayToday.length !== 0) {
          // Keep holiday status if it's a holiday
          await ZkUserRecord.updateOne(
            {
              "attendanceByDate.date": date,
              userSn: userSn,
            },
            {
              $set: {
                "attendanceByDate.$.status": "holiday",
                "attendanceByDate.$.holiday": true,
                "attendanceByDate.$.absent": false,
                "attendanceByDate.$.weekend": false,
                "attendanceByDate.$.isOnLeave": false,
                "attendanceByDate.$.remarks": holidayName,
              },
            }
          );
          console.log(`Updated attendance status to holiday for user ${employee.employeeNumber} on ${date}`);
        } else if (weekend) {
          // Keep weekend status if it's a weekend
          await ZkUserRecord.updateOne(
            {
              "attendanceByDate.date": date,
              userSn: userSn,
            },
            {
              $set: {
                "attendanceByDate.$.status": "weekend",
                "attendanceByDate.$.holiday": false,
                "attendanceByDate.$.absent": false,
                "attendanceByDate.$.weekend": true,
                "attendanceByDate.$.isOnLeave": false,
                "attendanceByDate.$.remarks": "",
              },
            }
          );
          console.log(`Updated attendance status to weekend for user ${employee.employeeNumber} on ${date}`);
        } else {
          // For all other cases, completely remove the attendance record for this date
          // This will make it as if the leave was never approved in the first place
          await ZkUserRecord.updateOne(
            {
              userSn: userSn,
              "attendanceByDate.date": date,
              "attendanceByDate.status": { $in: ["leave", "halfdayleave"] }
            },
            {
              $pull: {
                attendanceByDate: {
                  date: date,
                  status: { $in: ["leave", "halfdayleave"] }
                }
              }
            }
          );
          console.log(`Removed leave attendance record for user ${employee.employeeNumber} on ${date}`);
        }
      }
    }
  }
};

module.exports = {
  CalculateTotalPreviousLeave,
  isLeaveOverlap,
  getLeave_count,
  calculateDifferenceInMonths,
  calculateDifferenceInDays,
  LeaveTypeWithAssignedToEmpObject,
  isLeaveActivationAllowed,
  update_leave_for_attendance,
  remove_attendance_for_rejected_leave,
  getDatesBetween,
  total_allowed_leave_for_this_months,
  propertinateBalanceOfThisYear,
};
