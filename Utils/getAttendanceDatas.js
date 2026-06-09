// const NepaliDate = require("nepali-date-converter");
// const moment = require("moment");
// const { DeviceLogs1, DeviceLogs2 } = require("../model/Zk/DeviceLogs");
// const { Employee } = require("../model/Employee/Employee");
// const shiftModel = require("../model/Shift/shifts");
// const HolidaySchema = require("../model/Holiday/Holiday");
// const { getZkRecords } = require("./Zk/zkRecords");
// const { formattedNepaliDate, todaysDate } = require("./dateUtils");
// const Logger = require("./../../logger")("getAttendanceData.js");
// const getAttendanceData = async (zkInstanceVars, ZkUserRecord) => {
//   try {
//     const [logs1, logs2] = await Promise.all([
//       // getZkRecords(zkInstanceVars.zkInstance1),
//       [],
//       getZkRecords(zkInstanceVars.zkInstance2),
//     ]);

//     // const [logs] = await Promise.all(
//     //   Object.values(zkInstanceVars).map((zkInstance) =>
//     //     getZkRecords(zkInstance)
//     //   )
//     // );
// //     //test
// //     const attendanceData1 = await DeviceLogs1.find({});
// //     const attendanceData2 = await DeviceLogs2.find({});
// //     const holidays = await HolidaySchema.find({});

// //     // const todaysDate = '2080/03/22';
// //     const currentLogs1 = logs1;
// //     const currentLogs2 = logs2;

// //     const logs = [...currentLogs1, ...currentLogs2];
// //     // const logs = [...attendanceData1, ...attendanceData2];

// //     await DeviceLogs1.insertMany(currentLogs1);
// //     await DeviceLogs2.insertMany(currentLogs2);
// //     const results = logs.reduce((acc, record) => {
// //       // const formattedDate = todaysDate;
// //       const formattedDate = formattedNepaliDate(new Date(record.recordTime));
// //       const userSn = record.deviceUserId;
// //       if (!acc[userSn]) {
// //         acc[userSn] = {};
// //       }
// //       if (!acc[userSn][formattedDate]) {
// //         acc[userSn][formattedDate] = [];
// //       }
// //       acc[userSn][formattedDate].push(record);
// //       return acc;
// //     }, {});
// //     //manipulating the above data to get date,entryTime,exitTime and workHour
// //     const attendanceByUser = await Promise.all(
// //       Object.entries(results).map(async ([userSn, attendanceByDate]) => {
// //         const employee = await Employee.findOne({ employeeNumber: userSn });

// //         const regularShift = await shiftModel.findOne({
// //           shiftName: "Regular Shift",
// //         });
// //         let shift = {
// //           shiftName: "Regular Shift",
// //           startTime: "09:00 AM",
// //           endTime: "06:00 PM",
// //         };
// //         let shiftId = regularShift?._id;
// //         if (employee?.shifts?.length) {
// //           shiftId = employee.shifts[0];
// //         }

// //         shift = await shiftModel.findOne({ _id: shiftId });

// //         const attendanceByDateArray = [];
// //         const dates = Object.keys(attendanceByDate);

// //         const startDate = new NepaliDate(
// //           Math.min(...dates.map((d) => new NepaliDate(d).toJsDate().getTime()))
// //         );

// //         const endDate = new NepaliDate(
// //           Math.max(...dates.map((d) => new NepaliDate(d).toJsDate().getTime()))
// //         );

// //         let currentDate = startDate;

// //         while (currentDate <= endDate) {
// //           const date = currentDate.format("YYYY/MM/DD");
// //           const weekday = currentDate.getDay();
// //           const isWeekend = weekday === 0 || weekday === 6;
// //           const isHoliday =
// //             holidays.filter((item) => item.startDate === date).length > 0;

// //           if (isWeekend) {
// //             // if it's a Saturday or Sunday
// //             attendanceByDateArray.push({
// //               date,
// //               entryTime: "",
// //               exitTime: "",
// //               workHour: "",
// //               morningStatus: "",
// //               eveningStatus: "",
// //               holiday: true,
// //               absent: false,
// //               weekend: isWeekend,
// //               status: "weekend",
// //               // isOnLeave: await isOnLeave(),
// //             });
// //           } else if (attendanceByDate[date]) {
// //             const attendance = attendanceByDate[date];
// //             const entryTime = new Date(
// //               Math.min(
// //                 ...attendance.map((record) => new Date(record.recordTime))
// //               )
// //             );
// //             const exitTime = new Date(
// //               Math.max(
// //                 ...attendance.map((record) => new Date(record.recordTime))
// //               )
// //             );
// //             const workHour = (exitTime - entryTime) / 3600000;

// //             const entry = moment(entryTime, "HH:mm").format("HH:mm A");
// //             const exit = moment(exitTime, "HH:mm").format("HH:mm A");

// //             const morning = moment(shift.startTime, "hh:mm A").format("HH:mm");
// //             const evening = moment(shift.endTime, "hh:mm A").format("HH:mm");

// //             const checkInTime = moment(entryTime, "hh:mm A").format("HH:mm");
// //             const checkOutTime = moment(exitTime, "hh:mm A").format("HH:mm");

// //             const isLateIn = checkInTime > morning;
// //             const isEarlyOut = checkOutTime < evening;

// //             attendanceByDateArray.push({
// //               date,
// //               entryTime: entry,
// //               exitTime: entry === exit ? "-" : exit,
// //               workHour: parseFloat(workHour).toFixed(2),
// //               morningStatus: isLateIn ? "Late In" : "Timely In",
// //               eveningStatus: isEarlyOut ? "Early Out" : "Timely Out",
// //               holiday: false,
// //               absent: false,
// //               weekend: false,
// //               status: "present",
// //               // isOnLeave: await isOnLeave(),
// //             });
// //           } else if (isHoliday) {
// //             attendanceByDateArray.push({
// //               date,
// //               entryTime: "",
// //               exitTime: "",
// //               workHour: "",
// //               morningStatus: "",
// //               eveningStatus: "",
// //               holiday: isHoliday,
// //               absent: false,
// //               weekend: isWeekend,
// //               status: "holiday",
// //               // isOnLeave: await isOnLeave(),
// //             });
// //           } else {
// //             attendanceByDateArray.push({
// //               date,
// //               entryTime: "",
// //               exitTime: "",
// //               workHour: "",
// //               morningStatus: "",
// //               eveningStatus: "",
// //               absent: true,
// //               holiday: false,
// //               weekend: isWeekend,
// //               status: "leave",
// //               // isOnLeave: await isOnLeave(),
// //             });
// //           }
// //           currentDate.setDate(currentDate.getDate() + 1);
// //         }
// //         return {
// //           userSn,
// //           attendanceByDate: attendanceByDateArray,
// //         };
// //       })
// //     );

// //     await Promise.all(
// //       attendanceByUser.map(async (userAttendance) => {
// //         const existingAttendance = await ZkUserRecord.findOne({
// //           userSn: userAttendance.userSn,
// //         }).exec();
// //         if (existingAttendance) {
// //           // Update existing document
// //           const existingAttendanceByDate = existingAttendance.attendanceByDate;
// //           const newAttendanceByDate = userAttendance.attendanceByDate;
// //           for (const [index, entry] of newAttendanceByDate.entries()) {
// //             const existingEntry = existingAttendanceByDate.find(
// //               (e) => e.date === entry.date
// //             );
// //             // if (existingEntry) {
// //             //   // Update existing entry
// //             //   existingEntry.entryTime = entry.entryTime;
// //             //   existingEntry.exitTime = entry.exitTime;
// //             //   existingEntry.workHour = entry.workHour;
// //             // } else {
// //             //   // Add new entry
// //             //   existingAttendanceByDate.push(entry);
// //             // }
// //             // }
// //             // existingAttendance.markModified("attendanceByDate");
// //             // await existingAttendance.save();

// //             // ------------------'
// //             if (!existingEntry) {
// //               existingAttendanceByDate.push(entry);
// //             } else if (existingEntry.date === todaysDate) {
// //               existingEntry.entryTime = entry.entryTime;
// //               existingEntry.exitTime = entry.exitTime;
// //               existingEntry.workHour = entry.workHour;
// //             }
// //             // ------------------'
// //           }

// //           existingAttendance.markModified("attendanceByDate");
// //           await existingAttendance.save();
// //         } else {
// //           // Create new document
// //           await ZkUserRecord.create({
// //             userSn: userAttendance.userSn,
// //             attendanceByDate: userAttendance.attendanceByDate,
// //           });
// //         }
// //       })
// //     );
// //     return attendanceByUser;
// //   } catch (e) {
// //     Logger.printInfo("Error in getAttendanceData: ", e);
// //     return { message: "Something went wrong", e, status: 500 };
// //   }
// // };

// // module.exports = { getAttendanceData };
