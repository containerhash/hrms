const express = require("express");
const {
  createJob,
  getJobs,
  getJobsAdmin,
  getJobById,
  deleteJob,
  updateJob,
  searchJobs,
} = require("../../controller/Jobs/jobControllers");
const { isAuthenticated, isAdmin } = require("../../permissions");

const router = express.Router();
router.route("/").post(isAuthenticated, isAdmin, createJob).get(getJobs);
router.route("/admin").get(getJobsAdmin);
router.route("/:id").get(getJobById).put(updateJob).delete(deleteJob);
router.get("/getJobs/:title", searchJobs);

module.exports = router;
