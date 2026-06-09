const {
  createShift,
  getShiftData,
  assignShift,
  updateShift,
  deleteEmployeeShift,
  getShiftById,
  deleteIndividualShift,
  deleteShift,
  getEligibleEmpForShiftById,
  getShiftMappingData,
  getAssignableDevice,
} = require("../../controller/Shift/shiftController");

const {
  getWeekends,
  createWeekend,
  deleteWeekend,
  getEmployeeShiftForDate,
} = require("../../controller/Shift/weekendController");

const express = require("express");
const { verifyToken } = require("../../middleware/authentication");
const router = express.Router();

// Apply verifyToken middleware to all weekend routes
router.use("/weekends", verifyToken);

// Weekend exception routes - these need to come before parameterized routes
router
  .route("/weekends")
  .get(async (req, res) => {
    try {
      const result = await getWeekends(req);

      return res.status(result.status).json(result.response);
    } catch (error) {
      return res.status(500).json({
        success: false,
        message: "Internal server error",
        error: error.message,
      });
    }
  })
  .post(async (req, res) => {
    try {
      // Ensure user is authenticated and has an empId
      if (!req.user || !req.user.empId) {
        return res.status(401).json({
          success: false,
          message: "User not properly authenticated - missing employee ID",
        });
      }

      const result = await createWeekend(req);
      return res.status(result.status).json(result);
    } catch (error) {
      console.error("Error in POST /weekends:", error);
      return res.status(500).json({
        success: false,
        message: "Internal server error",
        error: error.message,
      });
    }
  });

router.route("/weekends/:id").delete(async (req, res) => {
  try {
    const result = await deleteWeekend(req);
    return res.status(result.status).json({
      success: result.success,
      message: result.message,
      ...(result.error && { error: result.error }),
    });
  } catch (error) {
    console.error("Error in DELETE /weekends/:id:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
});

// Shift routes
router.post("/", createShift);
router.get("/", getShiftData);
router.get("/getshiftmappingdata", getShiftMappingData);
router.get("/getdevices", getAssignableDevice);
router.get("/getEligibleEmp/:shiftId", getEligibleEmpForShiftById);
router.get("/:shiftId", getShiftById);
router.post("/:shiftId", assignShift);
router.delete("/:shiftId", deleteEmployeeShift);
router.delete("/deleteShift/:shiftId", deleteShift);
router.delete("/deleteIndividual/:shiftId", deleteIndividualShift);
router.patch("/:id", updateShift);

module.exports = router;
