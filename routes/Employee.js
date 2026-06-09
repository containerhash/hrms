const express = require("express");
const {
  checkEmail,
  getEmployee,
  addEmployee,
  updateEmployee,
  getEmployeeById,
  deleteEmployee,
  teamMembers,
  updateRequestByEmployee,
  getAllUpdateRequestByEmployee,
  processUpdateRequest,
  updateEmployeeOnboarding,
  getProjectAndTeam,
  getAllEmployeeId,
  // getReportingManagers, // Legacy - commented out
  getFilteredReportingManagers,
  getEmployeeHistoryByEmployeeId,
  getEmployeesByShift,
  sendEmployeeWelcomeMail,
  getEmployeesByReportingManager,
} = require("../controller/Employee/Employee");
const {
  updateOfficialDetail,
  getOfficialDetails,
  getEmployeeHistory,
  addEmployeeHistory,
} = require("../controller/Employee/officialDetails");
const router = express.Router();

router.post("/sendWelcomeMail/:id", sendEmployeeWelcomeMail);

// General employee routes
router.route("/").get(getEmployee);
router.route("/").post(addEmployee);

// Employee-specific routes
router.route("/checkEmail/:email").get(checkEmail);
router.route("/team").get(teamMembers);
router.route("/updateInfoRequestByEmployee/:id").post(updateRequestByEmployee);
router
  .route("/getAllUpdateRequestByEmployee")
  .get(getAllUpdateRequestByEmployee);
router.route("/processUpdateRequest/:id").patch(processUpdateRequest);
router.route("/onboarding").patch(updateEmployeeOnboarding);
router.route("/getProjectAndTeam").get(getProjectAndTeam);
router.route("/getAllEmployeeId").get(getAllEmployeeId);
// router.get("/reportingManager", getReportingManagers); // Legacy - commented out, use getFilteredReportingManager instead
router.get("/filteredReportingManager", getFilteredReportingManagers);
router.get("/employeeByShift", getEmployeesByShift);
router.get("/reporting-to/:managerId", getEmployeesByReportingManager);

// Official details routes
router
  .route("/:id/official-details")
  .get(getOfficialDetails) // Get current official details + official history
  .patch(updateOfficialDetail); // Update official details

router
  .route("/:id/history")
  .get(getEmployeeHistory) // Get employee history
  .post(addEmployeeHistory); // Add new history entry

router
  .route("/:id")
  .patch(updateEmployee)
  .get(getEmployeeById)
  .delete(deleteEmployee);

module.exports = router;
