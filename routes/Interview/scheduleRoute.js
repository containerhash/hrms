const express = require("express");
const {
  createSchedule,
  getAllSchedules,
  getScheduleByInterview,
  updateSchedule,
  deleteSchedule,
} = require("../../controller/Interview/scheduleController");

const { isAuthenticated, isAdmin } = require("../../permissions");
const { verifyToken } = require("../../middleware/authentication");

const router = express.Router();

router
  .route("/")
  .post(verifyToken, isAuthenticated, isAdmin, createSchedule)
  .get(verifyToken, isAuthenticated, isAdmin, getAllSchedules);

router.route("/:interviewId").get(verifyToken, isAdmin, getScheduleByInterview);

router
  .route("/:id")
  .put(verifyToken, isAuthenticated, isAdmin, updateSchedule)
  .delete(verifyToken, isAuthenticated, isAdmin, deleteSchedule);

module.exports = router;
