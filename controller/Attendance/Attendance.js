const { ZkUserRecord } = require("../../model/Attendance/zkAttendance");
const dotenv = require("dotenv");
const { Employee } = require("../../model/Employee/Employee");
dotenv.config({ path: "../config.env" });
const moment = require("moment");
const {
  changeToEnglishDate,
  formatDateYYYYMMDDDashed,
} = require("../../Utils/dateUtils");
const { getLeave_count } = require("../../Utils/leave.utils");
const { getWeekendDates } = require("../../../migration/update_weekend");
const { get_holiday_date_in_a_range } = require("../../Utils/holiday.utils");
const { stat } = require("@babel/core/lib/gensync-utils/fs");
const Logger = require("./../../../logger")("attendancecontroller.js");

//update user attendance
const updateAttendance = async (req, res) => {
  const { userSn, checkIn, checkOut, date, status } = req.body;
  const englishDate = formatDateYYYYMMDDDashed(changeToEnglishDate(date));
  try {
    const results = await ZkUserRecord.findOne({ userSn });
    const [selectedData] = results.attendanceByDate.filter(
      (each) => each.date === englishDate
    );

    const entryTimeMoment = moment.utc("09:00 AM", "hh:mm A");
    const exitTimeMoment = moment.utc("18:00 PM", "hh:mm A");

    if (!selectedData) {
      const checkInMoment = moment.utc(checkIn, "hh:mm A");
      const checkOutMoment = moment.utc(checkOut, "hh:mm A");

      const diff = checkOutMoment.diff(checkInMoment);
      const duration = moment.duration(diff);
      const workHour = duration.asHours().toFixed(2);

      const isLateIn = checkInMoment.isAfter(entryTimeMoment);
      const isEarlyOut = checkOutMoment.isBefore(exitTimeMoment);

      results.attendanceByDate.push({
        date: englishDate,
        entryTime: checkIn,
        exitTime: checkOut,
        status: "wfhpending",
        workHour: workHour === "NaN" ? "-" : workHour,
        morningStatus: isLateIn ? "Late In" : "Timely In",
        eveningStatus: isEarlyOut ? "Early Out" : "Timely Out",
        holiday: false,
        absent: false,
        weekend: false,
        isOnLeave: false,
      });
      await results.save();
      return res
        .status(200)
        .json({ success: "true", message: "Your Request Is Pending." });
    } else {
      if (selectedData.status === "weekend") {
        res.status(400).json({ sucees: "false", message: "Today is Weekend." });
      }
      if (selectedData.status === "wfhpending") {
        res.status(400).json({
          sucees: "false",
          message: "Your WFH Request is still pending.",
        });
      }
      if (status === "absent") {
        selectedData.status = "wfhpending";
      }
      if (status === "halfdayleave") {
        selectedData.status = "halfdayleave";
      }

      selectedData.entryTime = checkIn || selectedData.entryTime;
      selectedData.exitTime = checkOut || selectedData.exitTime;

      const checkInMoment = moment.utc(
        checkIn || selectedData.entryTime,
        "hh:mm A"
      );

      const checkOutMoment = moment.utc(
        checkOut || selectedData.exitTime,
        "hh:mm A"
      );
      const diff = checkOutMoment.diff(checkInMoment);
      const duration = moment.duration(diff);

      const workHour = duration.asHours().toFixed(2);
      const isLateIn = checkInMoment.isAfter(entryTimeMoment);
      const isEarlyOut = !checkOutMoment.isValid()
        ? true
        : checkOutMoment.isBefore(exitTimeMoment);
      selectedData.morningStatus = isLateIn ? "Late In" : "Timely In";
      selectedData.eveningStatus = isEarlyOut ? "Early Out" : "Timely Out";
      selectedData.workHour = workHour === "NaN" ? "-" : workHour;

      await results.save();
      res.status(200).json({
        success: true,
        message: `You Check In at ${checkInMoment}`,
        selectedData,
      });
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(200).json({ error });
  }
};

//get monthly attendance report
const getMonthlyAttendanceReport = async (req, res) => {
  const { startDate, endDate } = req.query;

  const englishstartDate = formatDateYYYYMMDDDashed(
    changeToEnglishDate(startDate)
  );
  const englishendDate = formatDateYYYYMMDDDashed(changeToEnglishDate(endDate));

  const weekendDates = await getWeekendDates(
    changeToEnglishDate(startDate),
    changeToEnglishDate(endDate)
  );
  const totalweeekend = weekendDates.length;

  const totaldays =
    moment(changeToEnglishDate(endDate)).diff(
      changeToEnglishDate(startDate),
      "days"
    ) + 1;
  let duty = totaldays - totalweeekend;

  try {
    const userDetails = await Employee.find({ status: "working" }).sort({
      employeeName: 1,
    });
    const monthlyReport = [];

    for (const user of userDetails) {
      let NewEnglishEndate = englishendDate;
      const result = await ZkUserRecord.aggregate([
        {
          $match: {
            userSn: user.employeeNumber,
          },
        },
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
          },
        },
      ]).exec();
      const get_holiday_count_for_months = await get_holiday_date_in_a_range(
        englishstartDate,
        englishendDate,
        user.gender
      );
      const get_ot = await ZkUserRecord.aggregate([
        {
          $match: {
            userSn: user.employeeNumber,
          },
        },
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
                    { $in: ["$$record.status", ["weekend", "holiday"]] },
                    { $ne: ["$$record.entryTime", ""] },
                  ],
                },
              },
            },
          },
        },
        {
          $addFields: {
            ot: { $size: "$attendanceByDate" },
          },
        },
        {
          $project: {
            _id: 0,
            ot: 1,
          },
        },
      ]).exec();

      const [get_ot_result] = get_ot;
      const total_holiday_for_month = get_holiday_count_for_months.length;
      const [report] = result;
      if (report && report.attendanceByDate) {
        const statusCounts = report.attendanceByDate.reduce((counts, item) => {
          const currentDate = moment();
          const itemDate = moment(item.date, "YYYY/MM/DD");
          if (!counts["holiday"]) counts["holiday"] = 0;
          // if (!counts["totalholiday"]) counts["totalholiday"] = 0;

          if (itemDate.isAfter(currentDate, "day")) {
            NewEnglishEndate = currentDate;
            if (item.status === "holiday") {
              // counts["totalholiday"] += 1;
            }
          } else {
            counts[item.status] = (counts[item.status] || 0) + 1;
            if (item.status === "holiday") {
              // counts["totalholiday"] += 1;
            }
            // Ensure correct total holiday count
          }
          counts["ot"] = get_ot_result.ot || 0;
          counts["totalholiday"] = total_holiday_for_month || 0;
          counts["userSn"] = user.employeeNumber;
          counts["employeeName"] = user.employeeName;
          return counts;
        }, {});

        if (Object.keys(statusCounts).length !== 0) {
          const leavecount = await getLeave_count(
            englishstartDate,
            NewEnglishEndate,
            user._id
          );

          if (leavecount) {
            leavecount.forEach((leaveData) => {
              switch (leaveData.leavetypeName) {
                case "Annual Leave":
                  statusCounts["annual"] = leaveData.leavecount || 0;
                  break;
                case "Sick Leave":
                  statusCounts["sick"] = leaveData.leavecount || 0;
                  break;
                case "Unpaid Leave":
                  statusCounts["unpaid"] = leaveData.leavecount || 0;
                  break;
                default:
                  statusCounts["other_leave"] =
                    (statusCounts["other_leave"] || 0) + leaveData.leavecount;
                  break;
              }
            });
          }

          const ensureDefaultCount = (type, defaultValue = 0) => {
            statusCounts[type] =
              statusCounts[type] !== undefined
                ? statusCounts[type]
                : defaultValue;
          };

          [
            "halfdayleave",
            "annual",
            "sick",
            "ot",
            "other_leave",
            "unpaid",
            "holiday",
            "weekend",
            "absent",
            "totalholiday",
          ].forEach((type) => {
            ensureDefaultCount(type);
          });

          statusCounts["present"] =
            (statusCounts["present"] || 0) +
            (statusCounts["WFH"] || 0) +
            (statusCounts["wfh"] || 0) +
            statusCounts["halfdayleave"] * 0.5;
          statusCounts["payroll"] = totaldays;
          statusCounts["duty"] =
            totaldays - totalweeekend - (total_holiday_for_month || 0);

          statusCounts["totalweekend"] = totalweeekend || 0;
          statusCounts["total"] =
            statusCounts["present"] +
            statusCounts["weekend"] +
            statusCounts["holiday"] +
            statusCounts["annual"] +
            statusCounts["sick"] +
            statusCounts["other_leave"];

          monthlyReport.push(statusCounts);
        }
      }
    }

    res.status(200).json({
      success: true,
      message: "Monthly report fetched successfully",
      monthlyReport: monthlyReport,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went wrong" });
  }
};
//delete attendance
const deleteAttendance = async (req, res) => {
  const { date, id } = req.query;
  try {
    const attendance = await ZkUserRecord.find({});
    attendance.map(async (each) => {
      const id = each._id;
      await ZkUserRecord.updateOne(
        { _id: id },
        { $pull: { attendanceByDate: { date } } }
      );
    });
    res.status(200).json({ message: "deleted" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json(error);
  }
};

async function updateWorkFromHomeStatus(req, res) {
  try {
    const { employeeNumber, wfh, date } = req.body;
    const attendance = await ZkUserRecord.findOne({ userSn: employeeNumber });

    const [selectedData] = attendance.attendanceByDate.filter(
      (each) => each.date === date
    );
    if (!selectedData) {
      return res.status(400).json({ message: "Work From Home not found!" });
    }
    if (selectedData.status === "wfhpending") {
      if (wfh === true) {
        selectedData.status = "WFH";
        selectedData.absent = false;
        selectedData.status = "WFH";
        await attendance.save();
        return res.status(202).json({ message: "Work From Home is approved!" });
      } else {
        selectedData.absent = true;
        selectedData.wfh = false;
        selectedData.status = "absent";
        await attendance.save();
        return res.status(202).json({ message: "Work From Home is rejected!" });
      }
    } else {
      return res.status(202).json({
        success: false,
        message: "WFH Status is already approved or rejected",
      });
    }
  } catch (error) {
    Logger.printError(error, req);
    return res.status(500).json({ error: "Something went wrong, Try Again!" });
  }
}

module.exports = {
  updateAttendance,
  getMonthlyAttendanceReport,
  deleteAttendance,
  updateWorkFromHomeStatus,
};
