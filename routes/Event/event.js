const express = require("express");
const router = express.Router();

const {
  createEvent,
  getAllEvent,
  updateEvent,
  deleteEvent,
  upcomingEvents,
} = require("../../controller/Event/event");

router.post("/", createEvent);
router.get("/", getAllEvent);
router.get("/upcoming", upcomingEvents);
router.patch("/:id", updateEvent);
router.delete("/:id", deleteEvent);
module.exports = router;
