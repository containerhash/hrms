const HolidaySchema = require("../../model/Holiday/Holiday");
const Logger = require("./../../../logger")("HolidayController.js");
const { conflictResponse } = require("./../../Utils/response/reponse.utils");
const { checkDuplicateFields } = require("./../../Utils/helperfunction");
const {
  getDatesBetween,
  calculateDifferenceInDays,
} = require("../../Utils/leave.utils");
const { Employee } = require("../../model/Employee/Employee");
const { ZkUserRecord } = require("../../model/Attendance/zkAttendance");
const { isWeekend } = require("./../../../migration/update_weekend_for_today");
const moment = require("moment");

const {
  getNepaliYearStartAndEndDates,
  nepaliMonthDays,
  thisyear,
  getYearFromEnglishUTC,
} = require("../../Utils/dateUtils");

const createHoliday = async (req, res) => {
  try {
    const { holidayName, startDate, ...rest } = req.body;

    if (!holidayName) {
      return res
        .status(400)
        .json({ success: false, message: "Please enter a valid name" });
    }

    const nepaliYear = getYearFromEnglishUTC(startDate);
    const NepaliDate = getNepaliYearStartAndEndDates(
      nepaliYear,
      nepaliMonthDays
    );
    const new_holiday_name = `${holidayName}_${nepaliYear}`;
    const filter = {
      holidayName: new RegExp(`^${new_holiday_name}$`, "i"),
      isDeleted: false,
      startDate: { $gte: NepaliDate.startDate, $lte: NepaliDate.endDate },
    };

    const checkHolidays = await checkDuplicateFields(HolidaySchema, filter);
    if (checkHolidays) {
      return conflictResponse(
        res,
        "A holiday with the same name already exists"
      );
    }

    const holiday = await HolidaySchema.create({
      holidayName: new_holiday_name,
      startDate,
      ...rest,
    });

    setImmediate(async () => {
      try {
        await updateHolidaysForAttendance(holiday);
      } catch (error) {
        console.error("Error updating holidays for attendance:", error);
      }
    });
    res.status(200).json({
      holiday,
      message: "Successfully created new holiday",
      success: true,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(500).json({ message: "Something went wrong", error: e.message });
  }
};

const getAllHoliday = async (req, res) => {
  try {
    // const holidays = await HolidaySchema.find({});
    const holidays = await HolidaySchema.find({ isDeleted: false });
    console.log(holidays, "holidays");
    res.status(200).json(holidays);
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error });
  }
};
const getHolidaysInRange = async (req, res) => {
  let { year } = req.query;
  const StartAndEndForthisYear = getNepaliYearStartAndEndDates(
    year,
    nepaliMonthDays
  );
  const startDate = StartAndEndForthisYear.startDate;
  const endDate = StartAndEndForthisYear.endDate;

  try {
    let query = { isDeleted: false };
    if (startDate && !endDate) {
      query.startDate = { $gte: startDate };
    } else if (!startDate && endDate) {
      query.endDate = { $lte: endDate };
    } else if (startDate && endDate) {
      query.startDate = { $gte: startDate };
      query.endDate = { $lte: endDate };
    }
    const holidays = await HolidaySchema.find(query)
      .sort({ startDate: 1, createdAt: -1 })
      .lean();
    const updatedholidays = holidays.map((holiday) => ({
      ...holiday,
      totalDays: calculateDifferenceInDays(holiday.startDate, holiday.endDate),
    }));
    res.status(200).json(updatedholidays);
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

const updateHoliday = async (req, res) => {
  const { id } = req.params;

  try {
    const existingHoliday = await HolidaySchema.findOne({
      _id: id,
      isDeleted: false,
    });

    if (!existingHoliday) {
      return res.status(404).json({
        success: false,
        message: "Holiday not found or already deleted",
      });
    }

    const StartAndEndForThisYear = getNepaliYearStartAndEndDates(
      thisyear,
      nepaliMonthDays
    );
    if (moment(existingHoliday.startDate) < StartAndEndForThisYear.startDate) {
      throw new Error(
        `Holiday Date does not fall within this year(${thisyear} date range`
      );
    }

    const updatedHoliday = await HolidaySchema.findByIdAndUpdate(id, req.body, {
      new: true,
    });

    setImmediate(async () => {
      try {
        await removeHolidaysForAttendance(existingHoliday);
        await updateHolidaysForAttendance(updatedHoliday);
      } catch (error) {
        console.error("Error updating holidays for attendance:", error);
      }
    });

    res.status(200).json({
      holiday: updatedHoliday,
      success: true,
      message: "Holiday Updated Successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message, error });
  }
};
const deleteHoliday = async (req, res) => {
  const { id } = req.params;

  try {
    const holiday = await HolidaySchema.findById(id);
    if (!holiday) {
      return res.status(404).json({
        success: false,
        message: "Holiday not found",
      });
    }

    const StartAndEndForThisYear = getNepaliYearStartAndEndDates(
      thisyear,
      nepaliMonthDays
    );

    if (moment(holiday.startDate) < StartAndEndForThisYear.startDate) {
      throw new Error("Holiday does not fall within this year date range");
    }

    await HolidaySchema.findByIdAndUpdate(id, { isDeleted: true });

    setImmediate(async () => {
      try {
        await removeHolidaysForAttendance(holiday);
      } catch (error) {
        console.error("Error updating holidays for attendance:", error);
      }
    });
    res.status(200).json({
      holiday,
      success: true,
      message: "Holiday Deleted Successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const updateHolidaysForAttendance = async (holiday) => {
  try {
    const getAllHolidayDates = getDatesBetween(
      holiday.startDate,
      holiday.endDate
    );
    let query = {
      status: "working",
    };
    if (holiday.applicableTo !== "all") {
      query.gender = holiday.applicableTo;
    }

    const applicableEmployees = await Employee.find(query);

    for (const date of getAllHolidayDates) {
      for (const employee of applicableEmployees) {
        const attendanceRecord = await ZkUserRecord.findOne({
          userSn: employee.employeeNumber,
        });

        if (attendanceRecord) {
          const attendanceEntry = attendanceRecord.attendanceByDate.find(
            (record) => record.date === date
          );
          if (!attendanceEntry) {
            await ZkUserRecord.updateOne(
              { userSn: employee.employeeNumber },
              {
                $push: {
                  attendanceByDate: {
                    date: date,
                    entryTime: "",
                    exitTime: "",
                    workHour: "",
                    morningStatus: "",
                    eveningStatus: "",
                    holiday: true,
                    absent: false,
                    weekend: false,
                    status: "holiday",
                    isOnLeave: false,
                    remarks: holiday.holidayName,
                  },
                },
              }
            );
            console.log(
              `Added holiday record for user ${employee.employeeNumber} on date ${date}.`
            );
          } else if (
            // attendanceEntry.status === "present" ||
            // attendanceEntry.status === "WFH" ||
            attendanceEntry.status === "leave"
          ) {
            await ZkUserRecord.updateOne(
              {
                userSn: employee.employeeNumber,
                "attendanceByDate.date": date,
              },
              {
                $set: {
                  "attendanceByDate.$.remarks": holiday.holidayName,
                },
              }
            );
            console.log("Updating holiday remarks for present employee");
          } else {
            await ZkUserRecord.updateOne(
              {
                userSn: employee.employeeNumber,
                "attendanceByDate.date": date,
              },
              {
                $set: {
                  "attendanceByDate.$.holiday": true,
                  "attendanceByDate.$.absent": false,
                  "attendanceByDate.$.weekend": false,
                  "attendanceByDate.$.status": "holiday",
                  "attendanceByDate.$.isOnLeave": false,
                  "attendanceByDate.$.remarks": holiday.holidayName,
                },
              }
            );
            console.log(
              `Updated attendance status to "holiday" for user ${employee.employeeNumber} on ${date}`
            );
          }
        }
      }
    }
    console.log("Holiday to Attendance update complete");
  } catch (e) {
    console.error("Error updating holidays for attendance:", e);
    throw e; // Re-throw the error to handle it in the calling function
  }
};

const removeHolidaysForAttendance = async (holiday) => {
  try {
    const getAllHolidayDates = getDatesBetween(
      holiday.startDate,
      holiday.endDate
    );
    let query = { status: "working" };
    if (holiday.applicableTo !== "all") {
      query.gender = holiday.applicableTo;
    }

    const applicableEmployees = await Employee.find(query);

    for (const date of getAllHolidayDates) {
      for (const employee of applicableEmployees) {
        const attendanceRecord = await ZkUserRecord.findOne({
          userSn: employee.employeeNumber,
          "attendanceByDate.date": date,
        });

        if (attendanceRecord) {
          const attendanceEntry = attendanceRecord.attendanceByDate.find(
            (record) => record.date === date
          );
          if (attendanceEntry.status === "holiday") {
            const currentDate = moment();
            const targetDate = moment(date, "YYYY/MM/DD");
            if (targetDate.isAfter(currentDate)) {
              await ZkUserRecord.updateOne(
                { userSn: employee.employeeNumber },
                {
                  $pull: {
                    attendanceByDate: {
                      date: date,
                      status: "holiday",
                    },
                  },
                }
              );
              console.log(
                `Removed holiday record for user ${employee.employeeNumber} on date ${date}.`
              );
            } else {
              const weekend = await isWeekend(date, employee.employeeNumber);
              const present =
                attendanceEntry.entryTime &&
                moment(attendanceEntry.entryTime, "hh:mm A", true).isValid();
              if (weekend) {
                await ZkUserRecord.updateOne(
                  {
                    "attendanceByDate.date": date,
                    userSn: employee.employeeNumber,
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
                console.log(
                  `Updated attendance status to weekend for user ${employee.employeeNumber} on ${date}`
                );
              } else if (present) {
                await ZkUserRecord.updateOne(
                  {
                    "attendanceByDate.date": date,
                    userSn: employee.employeeNumber,
                  },
                  {
                    $set: {
                      "attendanceByDate.$.status": "present",
                      "attendanceByDate.$.holiday": false,
                      "attendanceByDate.$.absent": false,
                      "attendanceByDate.$.weekend": false,
                      "attendanceByDate.$.isOnLeave": false,
                      "attendanceByDate.$.remarks": "",
                    },
                  }
                );
              } else {
                await ZkUserRecord.updateOne(
                  {
                    "attendanceByDate.date": date,
                    userSn: employee.employeeNumber,
                  },
                  {
                    $set: {
                      "attendanceByDate.$.status": "absent",
                      "attendanceByDate.$.holiday": false,
                      "attendanceByDate.$.absent": true,
                      "attendanceByDate.$.weekend": false,
                      "attendanceByDate.$.isOnLeave": false,
                      "attendanceByDate.$.remarks": "",
                    },
                  }
                );
                console.log(
                  `Updated attendance status to absent for user ${employee.employeeNumber} on ${date}`
                );
              }
            }
          } else {
            await ZkUserRecord.updateOne(
              {
                "attendanceByDate.date": date,
                userSn: employee.employeeNumber,
              },
              {
                $set: {
                  "attendanceByDate.$.remarks": "",
                },
              }
            );
          }
        }
      }
    }
    console.log("Successfully removed holiday from user attendance");
  } catch (error) {
    console.error("Error removing holidays for attendance:", error);
    throw error; // Re-throw the error to handle it in the calling function
  }
};

module.exports = {
  createHoliday,
  getAllHoliday,
  getHolidaysInRange,
  updateHoliday,
  deleteHoliday,
};
