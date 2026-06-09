const express = require("express");
const router = express.Router();
const { isAdmin } = require("../../permissions/index");

const {
  createHoliday,
  getAllHoliday,
  getHolidaysInRange,
  updateHoliday,
  deleteHoliday,
} = require("../../controller/Holiday/Holiday");




router.post("/", isAdmin, createHoliday);
router.get("/", getAllHoliday);
router.get("/getHolidaysInRange", getHolidaysInRange);
router.patch("/:id", isAdmin, updateHoliday);
router.delete("/:id", isAdmin, deleteHoliday);
module.exports = router;
