const express = require("express");
const {
  AddLeaveType,
  GetLeaveTypes,
  GetLeaveTypeById,
  UpdateLeaveTypeById,
  DeleteLeaveTypeById,
  AssignEmployeeByLeaveTypeId,
  RemoveEmployeeByLeaveTypeId,
  GetApplicableUserByLeaveTypeId,
  GetNotApplicableUserByLeaveTypeId,
  UpdateAllowedLeaveById,
  GetAllEmpBalanceSummary,
  GetEligibleLeaveTypesByEmpId,
  GetEmpBalanceSummaryById,
  GetLeaveHistoryByEmpId,
} = require("../../controller/Leave/leaveConfigureController");

const router = express.Router();
router.post("/", AddLeaveType);
router.get("/", GetLeaveTypes);
router.get("/balancesummary", GetAllEmpBalanceSummary);
router.get("/balancesummarybyid/:employeeid", GetEmpBalanceSummaryById);
router.get("/leavehistory", GetLeaveHistoryByEmpId);
router.get("/getEligibleLeaveType/:employeeid", GetEligibleLeaveTypesByEmpId);
router.patch("/assignEmployee", AssignEmployeeByLeaveTypeId);
router.patch("/removeAssignEmployee", RemoveEmployeeByLeaveTypeId);
router.get("/:id", GetLeaveTypeById);
router.patch("/:id", UpdateLeaveTypeById);
router.delete("/:id", DeleteLeaveTypeById);
router.get("/applicable/:leaveTypeId", GetApplicableUserByLeaveTypeId);
router.get("/notApplicable/:leaveTypeId", GetNotApplicableUserByLeaveTypeId);
router.patch("/allowedLeave/:leaveTypeId", UpdateAllowedLeaveById);

module.exports = router;
