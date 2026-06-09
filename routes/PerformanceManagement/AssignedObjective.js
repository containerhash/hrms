const express = require("express");
const router = express.Router();
const {
  assignObjective,
  getAssignedObjectives,
  getAssignedObjectiveById,
  updateAssignedObjective,
  deleteAssignedObjective,
  updateProgress,
  getPendingApprovals,
  approvePendingUpdate,
  getKpiProgress,
  updateKpiProgress,
  updatePendingApproval,
} = require("../../controller/PerformanceManagement/AssignedObjectiveController");
const { verifyToken } = require("../../middleware/authentication");

// Assigned objective routes
router.post("/assign", verifyToken, assignObjective);
router.get("/assigned", verifyToken, getAssignedObjectives);
router.get("/assigned/:id", verifyToken, getAssignedObjectiveById);
router.put("/assigned/:id", verifyToken, updateAssignedObjective);
router.delete("/assigned/:id", verifyToken, deleteAssignedObjective);
router.put("/assigned/:id/progress", verifyToken, updateProgress);
router.get("/assigned/:id/kpi-progress", verifyToken, getKpiProgress);
router.put("/assigned/:id/kpi-progress", verifyToken, updateKpiProgress);
router.get("/pending-approvals", verifyToken, getPendingApprovals);
router.put(
  "/assigned/:id/approve-pending-update",
  verifyToken,
  approvePendingUpdate
);
router.put(
  "/assigned/:id/pending-approval/:approvalIndex",
  verifyToken,
  updatePendingApproval
);

module.exports = router;
