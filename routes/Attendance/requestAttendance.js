const {
  getAttendanceRequest,
  createAttendanceRequest,
  updateAttendanceRequest,
  deleteAttendanceRequest,
  editAttendanceRequest,
  bulkCreateAttendanceRequests,
} = require("./../../controller/Attendance/requestAtttendance");
const router = require("express").Router();

router.get("/", getAttendanceRequest);
router.post("/", createAttendanceRequest);
router.post("/bulk", bulkCreateAttendanceRequests);
router.patch("/", updateAttendanceRequest);
router.patch("/:requestid", editAttendanceRequest);
router.delete("/:id", deleteAttendanceRequest);
module.exports = router;
