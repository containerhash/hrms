const {
  updateAttendance,
  getMonthlyAttendanceReport,
  deleteAttendance,
  updateWorkFromHomeStatus,
} = require("../../controller/Attendance/Attendance");

const router = require("express").Router();
router.patch("/updateAttendance", updateAttendance);
router.patch("/updateWorkFromHomeStatus", updateWorkFromHomeStatus);
router.get("/report", getMonthlyAttendanceReport);
router.get("/deleteAttendance", deleteAttendance);
module.exports = router;
