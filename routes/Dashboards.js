const express = require("express");
const {
  getDashboardData,
  getGenderRatio,
  getCountByDesignation,
  getWorkingFormat,
  getEmployeeCountByProjectDept,
  getRecruitmentProgress,
  getInterviewInProgress,
  getConfirmedApplicants,
  getProjectDesignationStats,
} = require("../controller/Dashboard/Dashboard");
const router = express.Router();

router.get("/", getDashboardData);
router.get("/getGenderRatio", getGenderRatio);
router.get("/getCountByDesignation", getCountByDesignation);
router.get("/getWorkingFormat", getWorkingFormat);
router.get("/getEmployeeCountByProjectDept", getEmployeeCountByProjectDept);
router.get("/getRecruitmentProgress", getRecruitmentProgress);
router.get("/getInterviewInProgress", getInterviewInProgress);
router.get("/getConfirmedApplicants", getConfirmedApplicants);
router.get("/getProjectDesignationStats", getProjectDesignationStats);

module.exports = router;
