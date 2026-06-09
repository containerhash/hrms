const express = require("express");
const router = express.Router();
const CompetencyStatusService = require("../../services/CompetencyStatusService");
const { verifyToken } = require("../../middleware/authentication");
const Logger = require("../../../logger")("competencyStatusRoutes.js");

const auth = verifyToken;

/**
 * Competency Status Routes
 * 
 * Handles competency status calculations, updates, and analytics
 */

// Get competency status history for an employee
router.get("/history/:employeeId", auth, async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { limit = 10, skip = 0 } = req.query;

    const history = await CompetencyStatusService.getCompetencyStatusHistory(employeeId, {
      limit: parseInt(limit),
      skip: parseInt(skip)
    });

    res.status(200).json({
      success: true,
      data: history,
      pagination: {
        limit: parseInt(limit),
        skip: parseInt(skip),
        hasMore: history.length === parseInt(limit)
      }
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to fetch competency status history"
    });
  }
});

// Get competency trends for an employee
router.get("/trends/:employeeId", auth, async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { months = 12 } = req.query;

    const trends = await CompetencyStatusService.getCompetencyTrends(employeeId, parseInt(months));

    res.status(200).json({
      success: true,
      data: trends,
      meta: {
        employeeId,
        period: `Last ${months} months`,
        generatedAt: new Date()
      }
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to fetch competency trends"
    });
  }
});

// Manual competency status update (for admin overrides)
router.post("/update-status", auth, async (req, res) => {
  try {
    const { employeeId, competencyId, status, level, reason } = req.body;

    if (!employeeId || !competencyId || !status) {
      return res.status(400).json({
        success: false,
        message: "Employee ID, competency ID, and status are required"
      });
    }

    const competencyStatuses = [{
      id: competencyId,
      status,
      level: level || null,
      calculatedAt: new Date(),
      source: 'manual',
      maxRating: 5,
      targetLevel: null,
      triggeredBy: req.user._id
    }];

    const result = await CompetencyStatusService.updateCompetencyStatus(employeeId, competencyStatuses);

    // Log manual override
    Logger.printInfo(`Manual competency status update`, {
      employeeId,
      competencyId,
      status,
      reason,
      updatedBy: req.user._id
    });

    res.status(200).json({
      success: true,
      message: "Competency status updated successfully",
      data: result
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to update competency status"
    });
  }
});

// Trigger competency recalculation for an employee
router.post("/recalculate/:employeeId", auth, async (req, res) => {
  try {
    const { employeeId } = req.params;
    const { force = false } = req.query;

    // Get employee's latest completed review
    const PerformanceReview = require("../../model/PerformanceManagement/PerformanceReview");
    const Employee = require("../../model/Employee/Employee");

    const employee = await Employee.findById(employeeId).populate('designation');
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found"
      });
    }

    const latestReview = await PerformanceReview.findOne({
      employee: employeeId,
      status: { $in: ["completed", "closed", "awaiting_acknowledgment", "disputed"] }
    }).sort({ updatedAt: -1 });

    if (!latestReview && !force) {
      return res.status(404).json({
        success: false,
        message: "No completed reviews found for this employee"
      });
    }

    // Calculate competency status from latest review
    const competencyStatuses = await CompetencyStatusService.calculateCompetencyStatus(
      employeeId,
      latestReview.feedbackResponses || [],
      employee.designation?._id?.toString(),
      employee.designationLevel
    );

    // Update competency records
    const result = await CompetencyStatusService.updateCompetencyStatus(employeeId, competencyStatuses);

    res.status(200).json({
      success: true,
      message: "Competency status recalculated successfully",
      data: {
        employeeId,
        reviewId: latestReview._id,
        competenciesUpdated: result.updatedCount,
        reviewDate: latestReview.updatedAt
      }
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to recalculate competency status"
    });
  }
});

// Get competency analytics for managers
router.get("/analytics/team/:managerId", auth, async (req, res) => {
  try {
    const { managerId } = req.params;
    const { period = 'quarter' } = req.query;

    // This would integrate with existing manager team competencies endpoint
    // For now, return a placeholder response
    res.status(200).json({
      success: true,
      message: "Team competency analytics endpoint - to be implemented",
      data: {
        managerId,
        period,
        note: "This endpoint will provide detailed team analytics, gap analysis, and trends"
      }
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to fetch team analytics"
    });
  }
});

module.exports = router;
