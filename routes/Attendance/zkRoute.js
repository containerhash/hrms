const {
  zkAttendanceUSerRecord,
  getZkAttendanceUserRecord,
  getUserMonthlyReport,
  restartZkDevice,
  attendanceStatus,
  generateImage,
} = require("../../controller/Attendance/zktecoMainController");

const {
  notifyEmployeesMorning,
  notifyEmployeewithTime,
  notifyByChoice,
  // notifyAttendanceReport,
  notifyLeaveOnSlack,
  notifyBirthdayOnSlack,
} = require("../../controller/Attendance/notifyEmployee");

const {
  updateEmployeeAttendance,
  getEmployeeRecordWithAttendance,
  getAttendanceByDate,
  getAttendanceByDateRange,
  getAllUserAttendanceByDateRange,
  getAttendanceByMonth,
  getSingleEmployeeRecordWithAttendance,
  getTotalWorkHourofEmployee,
  getWorkHoursofEmployee,
  getAttendanceByDateRangeAllEmployee,
} = require("../../controller/Attendance/employeeAttendance");

const {
  officeDataCount,
} = require("../../controller/Attendance/employeeCount");

const express = require("express");

const router = express.Router();
const multer = require("multer");
const upload = multer();

//Main route
router.post("/generateImage", generateImage);
router.post("/updatezkAttendanceRecord", zkAttendanceUSerRecord);

router.get("/getZkAttendanceUserRecord", getZkAttendanceUserRecord);
router.get("/getUserMonthlyReport", getUserMonthlyReport);
router.put("/updateEmployeeAttendance", updateEmployeeAttendance);
router.get("/getEmployeeRecordWithAttendance", getEmployeeRecordWithAttendance);
router.get(
  "/getSingleEmployeeRecordWithAttendance/:id",
  getSingleEmployeeRecordWithAttendance
);

router.get("/getAttendanceByDate", getAttendanceByDate);
router.get("/getAttendanceByDateRange", getAttendanceByDateRange);
router.get(
  "/getAttendanceByDateRangeAllEmployee",
  getAttendanceByDateRangeAllEmployee
);

router.get("/getAllUserAttendanceByDateRange", getAllUserAttendanceByDateRange);
router.get("/getAttendanceByMonth", getAttendanceByMonth);
router.get("/getTotalWorkHourofEmployee/:id", getTotalWorkHourofEmployee);
router.get("/getWorkHoursofEmployee/:id", getWorkHoursofEmployee);

//Slack Notify Route
router.get("/notifyEmployeesMorning", notifyEmployeesMorning);
router.get("/notifyEmployeewithTime", notifyEmployeewithTime);
router.post("/notifyByChoice", upload.single("image"), notifyByChoice);
// router.post("/notifyAttendanceReport", notifyAttendanceReport);
router.get("/notifyLeaveOnSlack", notifyLeaveOnSlack);
router.get("/notifyBirthdayOnSlack", notifyBirthdayOnSlack);
router.get("/attendanceStatus", attendanceStatus);
router.get("/restartZkDevice", restartZkDevice);

//Office User Data count
router.get("/getofficeDataCount", officeDataCount);
module.exports = router;
