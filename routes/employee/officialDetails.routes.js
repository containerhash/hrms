const express = require("express");
const router = express.Router();
const {
  createEmploymentRecord,
  getEmploymentTimeline,
  getCurrentEmploymentDetails,
  updateEmploymentRecord,
  deleteEmploymentRecord,
  createSimpleHistoryEntry,
} = require("../../controller/Employee/EmployeeOfficialDetailsController");

router.get(
  ["/official-details", "/:employeeId/official-details"],
  (req, res, next) => {
    next();
  },
  getCurrentEmploymentDetails
);

router.get(
  ["/timeline", "/:employeeId/timeline"],
  (req, res, next) => {
    next();
  },
  getEmploymentTimeline
);

// Create a new employment record
router.post("/:employeeId/employment-records", createEmploymentRecord);

// Create simple history entry
router.post("/history", createSimpleHistoryEntry);

// Update an employment record
router.put("/employment-records/:recordId", updateEmploymentRecord);

// Delete an employment record (soft delete)
router.delete("/employment-records/:recordId", deleteEmploymentRecord);

module.exports = router;
