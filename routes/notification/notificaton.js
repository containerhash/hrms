const express = require("express");
const {
  getAllNotification,
  getAllNotificationByUserID,
  getAllNotificationByManagerID,
  getAllLeaveCount,
  markNotificationsAsRead
} = require("../../controller/notification/notification");

const router = express.Router();
router.get("/admin", getAllNotification);
router.get("/manager/:userSn", getAllNotificationByManagerID);
router.get("/user/:userSn", getAllNotificationByUserID);
router.patch("/user/:userSn/mark-read", markNotificationsAsRead);
router.get("/leavecount", getAllLeaveCount);

module.exports = router;
