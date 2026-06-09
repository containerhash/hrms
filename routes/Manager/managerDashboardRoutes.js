const express = require("express");
const router = express.Router();
const managerDashboardController = require("../../controller/Manager/managerDashboardController");

// Dashboard Stats
router.get("/:managerId/stats", managerDashboardController.getDashboardStats);

// Team Attendance Today
router.get("/:managerId/attendance/today", managerDashboardController.getTeamAttendanceToday);

// Team Attendance by Date
router.get("/:managerId/attendance", managerDashboardController.getTeamAttendanceByDate);

// Team Monthly Attendance
router.get("/:managerId/attendance/monthly", managerDashboardController.getTeamMonthlyAttendance);

// Pending Actions
router.get("/:managerId/pending-actions", managerDashboardController.getPendingActions);

// Team Productivity
router.get("/:managerId/productivity", managerDashboardController.getTeamProductivity);

// Employees on Leave Today
router.get("/:managerId/leaves/today", managerDashboardController.getEmployeesOnLeaveToday);

// Upcoming Leaves
router.get("/:managerId/leaves/upcoming", managerDashboardController.getUpcomingLeaves);

// Manager Insights
router.get("/:managerId/insights", managerDashboardController.getManagerInsights);

module.exports = router;
