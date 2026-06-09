const ZKLib = require("zklib-js");
const dotenv = require("dotenv");
const { ZkUserRecord } = require("../../model/Attendance/zkAttendance");
const { Employee } = require("../../model/Employee/Employee");
const {
  getPayRollDate,
  getSaturdaysAndSundays,
  getDaysInMonth,
} = require("../../Utils/DateServices");
const NepaliDate = require("nepali-date-converter");
dotenv.config({ path: "../config.env" });
const { DeviceLogs1, DeviceLogs2 } = require("../../model/Zk/DeviceLogs");
const { deleteDuplicateData } = require("../../Utils/Zk/DeleteDuplicateData");
const { createCanvas } = require("canvas");
const { OLD_OFFICE, NEW_OFFICE } = require("../../config");
const { getAttendanceData } = require("../../Utils/getAttendanceDatas");

const Logger = require("./../../../logger")("zktecoMainController.js");
const { jsPDF } = require("jspdf");
require("jspdf-autotable");
const moment = require("moment");

const { nepaliMonthDays } = require("../../Utils/dateUtils.js");

// helper date funcs
const getLastDateOfMonth = (year, month) => {
  const yearData = nepaliMonthDays[year];

  const daysInMonth = yearData?.[month - 1];

  if (!daysInMonth) {
    throw new Error(
      `Invalid year or month: year=${year}, month=${month} not found in nepaliMonthDays`
    );
  }

  const paddedMonth = month.toString().padStart(2, "0");
  const paddedDay = daysInMonth.toString().padStart(2, "0");

  return `${year}/${paddedMonth}/${paddedDay}`;
};

const getFirstDateOfMonth = (year, month) => {
  return `${year}/${month.toString().padStart(2, "0")}/01`;
};

const formatDateYYYYMMDDDashed = (date) => {
  return moment(date).format("YYYY/MM/DD");
};

const changeToEnglishDate = (nepaliDate) => {
  const date = new NepaliDate(nepaliDate);
  const englishDate = date.toJsDate();
  return englishDate;
};

const changeToNepaliDate = (englishDate) => {
  const date = new Date(englishDate);
  const nepaliDate = new NepaliDate(date);
  const formattedDate = nepaliDate.format("YYYY-MM-DD");
  return formattedDate;
};
//

const zkAttendanceUSerRecord = async () => {
  // !--------------- get IP Address from MongodDb database-------------

  const zkInstance1 = new ZKLib(OLD_OFFICE, 4370, 5200, 5000);
  const zkInstance2 = new ZKLib(NEW_OFFICE, 4370, 5200, 5000);
  const zkInstanceVars = { zkInstance1, zkInstance2 };

  try {
    await zkInstance1.createSocket();
    await zkInstance2.createSocket();
    await getAttendanceData(zkInstanceVars, ZkUserRecord);
    await zkInstance1.disconnect();
    await zkInstance2.disconnect();

    deleteDuplicateData(DeviceLogs1);
    deleteDuplicateData(DeviceLogs2);
  } catch (error) {
    Logger.printInfo(`Error in getting attendance data: ${error}`);
  }
};

// get user attendance record
const getZkAttendanceUserRecord = async (req, res) => {
  try {
    const attendance = await ZkUserRecord.find({}).exec();
    res.status(200).json(attendance);
  } catch (e) {
    Logger.printError(e, req);
    res.status(500).json({ message: "Something went wrong", e });
  }
};

// controller function to create monthly Report of Employee
const getUserMonthlyReport = async (req, res) => {
  const date = new NepaliDate();
  const year = date.getYear();
  const month = date.getMonth();
  try {
    const userRecord = await ZkUserRecord.find();
    const employees = await Employee.find().sort({ employeeName: 1 });
    const employeeDatas = employees.map((employee) => {
      return { num: employee.employeeNumber, name: employee.employeeName };
    });

    if (!userRecord) {
      return res.status(404).json({ error: "User record not found" });
    }

    const weekend = getSaturdaysAndSundays(year, month);
    const payRollDate = getPayRollDate();
    const workDays = payRollDate - weekend;
    const userData = await Promise.all(
      employeeDatas.map(async (employeeData) => {
        const { num, name } = employeeData;
        const userSn = num;
        const attendanceRecords = await ZkUserRecord.find({ userSn });
        const monthlyData = groupAttendanceRecordsByMonth(attendanceRecords);
        const payRollData = monthlyData.map((monthData) => {
          const { monthName, attendanceByDate } = monthData;

          const absentDays = attendanceByDate.filter(
            (record) => record.absent && !record.holiday
          ).length;
          const presentDays = attendanceByDate.filter(
            (record) => !record.absent && !record.holiday
          ).length;
          return {
            userSn,
            name,
            monthName,
            payRollDate,
            weekend,
            workDays,
            absentDays,
            presentDays,
          };
        });
        return payRollData;
      })
    );

    return res.status(200).json({ userData });
  } catch (err) {
    Logger.printError(err, req);
    return res.status(500).json({ error: "Server error", err });
  }
};

//get month wise attendance of employee
const groupAttendanceRecordsByMonth = (attendanceRecords) => {
  const groupedData = {};
  attendanceRecords.forEach((record) => {
    record.attendanceByDate.map((data) => {
      const date = new NepaliDate(data.date);
      const monthName = date.getMonth();
      if (!groupedData[monthName]) {
        groupedData[monthName] = {
          monthName,
          attendanceByDate: [],
        };
      }
      groupedData[monthName].attendanceByDate.push(record);
    });
  });
  return Object.values(groupedData);
};

const attendanceStatus = async (req, res) => {
  const { date } = req.query;

  const totalEmployee = await Employee.countDocuments({ status: "working" });
  const result = await ZkUserRecord.aggregate([
    {
      $project: {
        attendanceByDate: {
          $filter: {
            input: "$attendanceByDate",
            as: "record",
            cond: {
              $and: [{ $eq: ["$$record.date", date] }],
            },
          },
        },
      },
    },
    { $unwind: "$attendanceByDate" },
  ]).exec();

  // const presentUser = result.length;
  const presentUser = result.filter(
    (item) => item.attendanceByDate.status === "present"
  ).length;
  const absentUser = result.filter(
    (item) => item.attendanceByDate.status === "absent"
  ).length;

  const timleyIn = result.filter(
    (item) => item.attendanceByDate.morningStatus === "Timely In"
  ).length;
  const lateIn = result.filter(
    (item) => item.attendanceByDate.morningStatus === "Late In"
  ).length;

  const timleyOut = result.filter(
    (item) => item.attendanceByDate.morningStatus === "Timely Out"
  ).length;

  const EarlyOut = result.filter(
    (item) => item.attendanceByDate.morningStatus === "Early Out"
  ).length;

  const WFH = result.filter(
    (item) => item.attendanceByDate.status === "WFH"
  ).length;

  const leave = result.filter(
    (item) => item.attendanceByDate.status === "leave"
  ).length;
  const halfdayleave = result.filter(
    (item) => item.attendanceByDate.status === "halfdayleave"
  ).length;

  res.status(200).json({
    totalEmployee,
    presentUser,
    absentUser,
    lateIn,
    timleyOut,
    timleyIn,
    EarlyOut,
    WFH,
    halfdayleave,
    leave,
  });
};

const restartZkDevice = async (req, res) => {
  try {
    deleteDuplicateData(DeviceLogs1);
    deleteDuplicateData(DeviceLogs2);
    res.status(200).json({ message: "deleted duplicate" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "something went wrong" });
  }
};

//generate attendance report image
const generateAttendanceCalendar = async (calendarData) => {
  const canvasWidth = 800;
  const canvasHeight = 500;
  const cellWidth = canvasWidth / 8;
  const cellHeight = 80;
  const boxPadding = 20;
  const boxBorderWidth = 2;
  const boxBorderColor = "#000000";
  const boxBackgroundColor = "#ffffff";

  const canvas = createCanvas(canvasWidth, canvasHeight);
  const ctx = canvas.getContext("2d");

  // Set the background color to white
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, canvasWidth, canvasHeight);

  // Retrieve the current Nepali date
  const nepaliDate = new NepaliDate();
  const year = nepaliDate.getYear();
  const month = (nepaliDate.getMonth() + 1).toString().padStart(2, "0");

  // Generate the calendar for the specified month
  const daysInMonth = getDaysInMonth(year, month);
  let xOffset = 0;
  let yOffset = 80;

  for (let i = 1; i <= daysInMonth; i++) {
    const date =
      year + "/" + month.padStart(2, "0") + "/" + i.toString().padStart(2, "0");

    // Check if the date has attendance data
    if (calendarData[date]) {
      const { entryTime, exitTime } = calendarData[date];

      // Draw the box
      ctx.fillStyle = boxBackgroundColor;
      ctx.fillRect(xOffset, yOffset, cellWidth, cellHeight);

      // Draw the border
      ctx.strokeStyle = boxBorderColor;
      ctx.lineWidth = boxBorderWidth;
      ctx.strokeRect(xOffset, yOffset, cellWidth, cellHeight);

      // Draw the text
      ctx.fillStyle = "#000000";
      ctx.font = "12px Arial";
      ctx.textAlign = "center";
      ctx.fillText(date, xOffset + cellWidth / 2, yOffset + boxPadding + 15);
      ctx.fillText(
        entryTime,
        xOffset + cellWidth / 2,
        yOffset + boxPadding + 35
      );
      ctx.fillText(
        exitTime,
        xOffset + cellWidth / 2,
        yOffset + boxPadding + 55
      );

      // Draw the title
      const title = `Attendance Report for Month ${getMonthName(month)}`;
      ctx.fillStyle = "#000000";
      ctx.font = "bold 14px Arial";
      ctx.textAlign = "center";
      ctx.fillText(title, canvasWidth / 2, 50);
    }

    xOffset += cellWidth;
    if (xOffset >= canvasWidth) {
      xOffset = 0;
      yOffset += cellHeight;
    }
  }

  return canvas;
};

//function to get month name from month index
const getMonthName = (month) => {
  const months = [
    "Baisakh",
    "Jestha",
    "Ashad",
    "Shrawan",
    "Bhadra",
    "Ashwin",
    "Kartik",
    "Mangsir",
    "Poush",
    "Magh",
    "Falgun",
    "Chaitra",
  ];
  const monthIndex = parseInt(month, 10) - 1;
  return months[monthIndex];
};

//to generate image calendar of employee montly attendance report
const generateImage = async (email) => {
  const nepaliDate = new NepaliDate();
  const year = nepaliDate.getYear();
  const month = (nepaliDate.getMonth() + 1).toString().padStart(2, "0");
  try {
    // Retrieve the attendance records for the specified month for the employee
    const employee = await Employee.findOne({ email }).populate({
      path: "attendanceRecords",
      populate: {
        path: "attendanceByDate",
        model: "Attendance",
      },
    });

    // Filter the attendance records for the specified month
    const attendanceRecords = employee.attendanceRecords.reduce(
      (acc, record) => {
        const filteredRecords = record.attendanceByDate.filter((entry) => {
          const entryDate = new NepaliDate(entry.date);
          // console.log("entryDate", entryDate);
          const entryYear = entryDate.getYear();
          // console.log("entryYear", entryYear);
          const entryMonth = (entryDate.getMonth() + 1)
            .toString()
            .padStart(2, "0");
          // console.log("entryMonth", entryMonth);
          return entryYear === year && entryMonth === month;
        });

        if (filteredRecords.length > 0) {
          acc.push({
            _id: record._id,
            attendanceByDate: filteredRecords,
          });
        }

        return acc;
      },
      []
    );

    // Prepare the data for the calendar image
    const calendarData = attendanceRecords.reduce((acc, record) => {
      record.attendanceByDate.forEach((entry) => {
        const { date, entryTime, exitTime, weekend, holiday } = entry;
        let formattedEntryTime = entryTime;
        let formattedExitTime = exitTime;

        if (!entryTime && !exitTime) {
          formattedEntryTime = holiday
            ? "Holiday"
            : weekend
              ? "Weekend"
              : "Absent";
          formattedExitTime = formattedEntryTime;
        }

        acc[date] = {
          entryTime: formattedEntryTime,
          exitTime: formattedExitTime,
        };
      });
      return acc;
    }, {});

    // Generate the calendar image
    const image = await generateAttendanceCalendar(calendarData);
    // Convert the image to a buffer
    const imageBuffer = await image.toBuffer("image/png");

    // // Return the image buffer
    return imageBuffer;
  } catch (error) {
    Logger.printInfo(`Error generating attendance calendar: ${error}`);
  }
};

const createMonthlyAttendanceReport = async (email) => {
  try {
    const year = new NepaliDate().getYear(); // Current Nepali year
    const month = new NepaliDate().getMonth() + 1;

    const startDateNepali = getFirstDateOfMonth(year, month);
    const endDateNepali = getLastDateOfMonth(year, month);

    const startDateEnglish = changeToEnglishDate(startDateNepali);
    const endDateEnglish = changeToEnglishDate(endDateNepali);

    // Fetch employee details
    const employee = await Employee.findOne({ email }).populate({
      path: "attendanceRecords",
      populate: { path: "attendanceByDate", model: "Attendance" },
    });

    if (!employee) {
      throw new Error(`Employee with email ${email} not found`);
    }

    // Fetch attendance records for the given month
    const attendanceRecords = await ZkUserRecord.aggregate([
      { $match: { userSn: parseInt(employee.employeeNumber) } },
      {
        $project: {
          attendanceByDate: {
            $filter: {
              input: "$attendanceByDate",
              as: "record",
              cond: {
                $and: [
                  {
                    $gte: [
                      "$$record.date",
                      formatDateYYYYMMDDDashed(startDateEnglish),
                    ],
                  },
                  {
                    $lte: [
                      "$$record.date",
                      formatDateYYYYMMDDDashed(endDateEnglish),
                    ],
                  },
                ],
              },
            },
          },
        },
      },
      { $unwind: "$attendanceByDate" },
    ]);

    // **Initialize summary counters**
    const totalDays = getLastDateOfMonth(year, month).trim().split("/").pop();
    let totalWorkedHours = 0;
    let totalPresentDays = 0;
    let officeDays = 0;
    let wfhCount = 0;
    let holidayCount = 0;
    let weekendCount = 0;
    let leaveCount = 0;
    let absentCount = 0;

    // **Loop through attendance records to calculate summary**
    attendanceRecords.forEach((record) => {
      const { status, workHour } = record.attendanceByDate;

      switch (status) {
        case "present":
          totalPresentDays++;
          officeDays++;
          totalWorkedHours += workHour ? parseFloat(workHour) : 0;
          break;
        case "WFH":  // Changed from 'wfh' to 'WFH' to match model enum
          totalPresentDays++;
          wfhCount++;
          totalWorkedHours += workHour ? parseFloat(workHour) : 0;
          break;
        case "weekend":
          weekendCount++;
          break;
        case "absent":
          absentCount++;
          break;
        case "leave":
          leaveCount++;
          break;
        case "holiday":
          holidayCount++;
          break;
      }
    });

    const NepaliMonths = [
      "Baisakh",
      "Jestha",
      "Ashad",
      "Shrawan",
      "Bhadra",
      "Ashwin",
      "Kartik",
      "Mangsir",
      "Poush",
      "Magh",
      "Falgun",
      "Chaitra",
    ];
    const monthName = NepaliMonths[month - 1];

    // **Create PDF**
    const doc = new jsPDF("p", "mm", "a4");
    const title = `Attendance Report - ${year} - ${monthName}`;
    const employeeName = employee.employeeName || "-";

    // Add title
    doc.setFontSize(16).setFont("helvetica", "bold");
    doc.text(title, 14, 20);

    // Add employee name
    doc.setFontSize(12).setFont("helvetica", "bold");
    doc.text(`Employee Name: ${employeeName}`, 15, 30);

    // **Add summary section**
    doc.setFontSize(11).setFont("helvetica", "normal");
    doc.text(
      `Present Days (Total): ${totalPresentDays}
  - Office: ${officeDays}
  - Work From Home: ${wfhCount}
Total Working Days: ${totalDays}
Total Worked Hours: ${totalWorkedHours.toFixed(1)}
Holidays: ${holidayCount}
Weekend Days: ${weekendCount}
Leave Days: ${leaveCount}
Absent Days: ${absentCount}`,
      14,
      40
    );

    // Define table headers
    const headers = [
      "SN",
      "DATE",
      "STATUS",
      "ENTRY STATUS",
      "CLOCK IN",
      "EXIT STATUS",
      "CLOCK OUT",
      "WORK HOURS",
      "REMARKS",
    ];

    // **Map attendance records to table body**
    const body = attendanceRecords.map((item, index) => {
      const date = new Date(item.attendanceByDate.date);
      const nepaliDate = changeToNepaliDate(date);

      return [
        index + 1,
        nepaliDate || "-",
        item.attendanceByDate.status || "-",
        item.attendanceByDate.morningStatus || "-",
        item.attendanceByDate.entryTime || "-",
        item.attendanceByDate.eveningStatus || "-",
        item.attendanceByDate.exitTime || "-",
        item.attendanceByDate.workHour || "-",
        item.attendanceByDate.remarks || "-",
      ];
    });

    // **Add table to PDF**
    doc.autoTable({
      startY: 80,
      head: [headers],
      body,
      theme: "grid",
      styles: { fontSize: 10, cellPadding: 2 },
      headStyles: {
        fillColor: [0, 128, 128],
        textColor: [255, 255, 255],
        fontStyle: "bold",
        halign: "center",
      },
      bodyStyles: { halign: "center" },
      alternateRowStyles: { fillColor: [245, 245, 245] },
      didParseCell: (data) => {
        const { column, cell, row } = data;
        if (row.section === "head") return;

        const item = attendanceRecords[row.index].attendanceByDate;

        // **Conditional Formatting**
        if (column.index === 2) {
          switch (item.status) {
            case "present":
              cell.styles.textColor = [0, 128, 0];
              break;
            case "absent":
              cell.styles.textColor = [255, 0, 0];
              break;
            case "WFH":
              cell.styles.textColor = [0, 128, 255];
              break;
            case "weekend":
              cell.styles.textColor = [255, 128, 128];
              break;
            case "leave":
              cell.styles.textColor = [255, 78, 203];
              break;
          }
        }

        if (column.index === 3 && item.morningStatus === "Late In") {
          cell.styles.textColor = [255, 0, 0];
        } else if (column.index === 3 && item.morningStatus === "Timely In") {
          cell.styles.textColor = [0, 128, 0];
        }

        if (column.index === 5 && item.eveningStatus === "Early Out") {
          cell.styles.textColor = [255, 0, 0];
        } else if (column.index === 5 && item.eveningStatus === "Timely Out") {
          cell.styles.textColor = [0, 128, 0];
        }

        if (
          column.index === 8 &&
          ["Annual Leave", "Sick Leave"].includes(item.remarks)
        ) {
          cell.styles.textColor = [228, 0, 0];
        }
      },
    });

    // **Return PDF buffer**
    const pdfBuffer = Buffer.from(doc.output("arraybuffer"));
    return pdfBuffer;
  } catch (error) {
    console.error("Error generating attendance report:", error);
    throw error;
  }
};

module.exports = {
  zkAttendanceUSerRecord,
  getZkAttendanceUserRecord,
  getUserMonthlyReport,
  restartZkDevice,
  groupAttendanceRecordsByMonth,
  attendanceStatus,
  generateImage,
  createMonthlyAttendanceReport,
  getMonthName,
};
// !--------------- get IP Address from MongodDb database-------------
