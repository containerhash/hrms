const express = require("express");
const router = express.Router();

const {
  createObjective,
  getAllObjective,
  getObjectiveById,
  updateObjective,
  deleteObjective,
  getObjectiveByUser,
  getProgressHistory,
  reassignObjective,
  assignObjective,
} = require("../../controller/PerformanceManagement/ObjectiveController");

const {
  getObjectivesSummary,
  getObjectivesByStatus,
  getObjectivesByCategory,
  getEmployeesProgress,
  getAvailableQuarters,
  getUserObjectivesSummary,
} = require("../../controller/PerformanceManagement/AdminSummaryController");

const {
  getManagerObjectivesSummary,
  getManagerObjectivesByStatus,
  getManagerObjectivesByCategory,
  getManagerEmployeesProgress,
  getManagerEmployeesAtRisk,
} = require("../../controller/PerformanceManagement/ManagerSummaryController");

router.post("/", createObjective);
router.post("/reassign", reassignObjective);
router.put("/assign/:id", assignObjective);
router.get("/", getAllObjective);
router.get("/userobjective", getObjectiveByUser);
router.get("/progresshistory/:id", getProgressHistory);
router.get("/:id", getObjectiveById);
router.put("/:id", updateObjective);
router.delete("/:id", deleteObjective);

// Admin Summary Routes
router.get("/admin/summary", getObjectivesSummary);
router.get("/admin/user-summary", getUserObjectivesSummary);
router.get("/admin/by-status", getObjectivesByStatus);
router.get("/admin/by-category", getObjectivesByCategory);
router.get("/admin/employees/progress", getEmployeesProgress);
router.get("/admin/available-quarters", getAvailableQuarters);

// Manager Summary Routes
router.get("/manager/summary", getManagerObjectivesSummary);
router.get("/manager/by-status", getManagerObjectivesByStatus);
router.get("/manager/by-category", getManagerObjectivesByCategory);
router.get("/manager/employees/progress", getManagerEmployeesProgress);
router.get("/manager/employees/at-risk", getManagerEmployeesAtRisk);

module.exports = router;
