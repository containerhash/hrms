const express = require("express");
const multer = require("multer");

const {
  CreateLeave,
  GetLeaves,
  GetLeavesById,
  GetLeavesByEmployeeId,
  GetLeavesByRequestedTo,
  ChangeAppliedLeaveStatus,
  GetAllowedLeaveByLeaveTypeID,
  GetApprovedLeaveByLeaveTypeId,
  GetLeaveBalanceByEmpId,
  ImportLeaveReport,
  changeAprovedLeaveDate,
  deleteleave,
  cancelLeaveRequest,
  adminDeleteLeave,
  UpdatePendingLeave,
} = require("../../controller/Leave/leavesController");

const router = express.Router();

/* MULTER CONFIG */
const storage = multer.memoryStorage();
multer({
  storage: storage,
});

const importStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "public");
  },
});
const uploadFile = multer({ storage: importStorage });

router.post("/", CreateLeave);
router.get("/", GetLeaves);
router.post("/changedate/:id", changeAprovedLeaveDate);
router.get("/getAllowedLeave", GetAllowedLeaveByLeaveTypeID);
router.get("/getApprovedLeave", GetApprovedLeaveByLeaveTypeId);
router.patch("/:leaveId", ChangeAppliedLeaveStatus);
router.get("/:leaveId", GetLeavesById);
router.get("/getByEmployeeId/:employeeId", GetLeavesByEmployeeId);
router.get("/getByManagerId/:managerId", GetLeavesByRequestedTo);
router.get("/getLeaveBalance/:leaveTypeId/:employeeId", GetLeaveBalanceByEmpId);
router
  .route("/ImportLeaveReport")
  .post(uploadFile.single("ImportLeaveReport"), ImportLeaveReport);
router.delete("/:leaveId", deleteleave);
router.patch("/cancel/:leaveId", cancelLeaveRequest);
router.delete("/admin/:leaveId", adminDeleteLeave);
router.put("/update/:leaveId", UpdatePendingLeave);

module.exports = router;
