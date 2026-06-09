const express = require("express");
const multer = require("multer");
const {
  createCompany,
  getDetails,
  deleteCompany,
  updateDetails,
  deleteHandbook,
  getStats,
} = require("../controller/Company/company.controller");
const { createForm } = require("../controller/Company/Survey");

/* MULTER CONFIG */
const storage = multer.memoryStorage();
const upload = multer({ storage });

const router = express.Router();

router.route("/").get(getDetails).post(createCompany);
router.route("/stats").get(getStats);
router.route("/:id").patch(updateDetails).delete(deleteCompany);
router.route("/:id/handbook/:handbookId").delete(deleteHandbook);

router.route("/survey/createForm").post(createForm);

module.exports = router;
