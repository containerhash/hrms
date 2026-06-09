const {
  AssignedObjective,
} = require("../../model/PerformanceManagement/AssignedObjective");
const {
  ObjectiveCategory,
} = require("../../model/PerformanceManagement/ObjectiveCategory");
const { Employee } = require("../../model/Employee/Employee");
const {
  ReviewCycle,
} = require("../../model/PerformanceManagement/ReviewCycle");
const Logger = require("./../../../logger")("AdminSummaryController.js");

// Helper function to filter by review cycle
const filterByReviewCycle = async (objectives, cycleValue) => {
  if (!cycleValue) return objectives;

  // Parse cycleValue (format: "cycleId_cycleOrder")
  const [cycleId, cycleOrder] = cycleValue.split("_");

  if (!cycleId || !cycleOrder) return objectives;

  try {
    // Get the review cycle and specific cycle dates
    const reviewCycle = await ReviewCycle.findById(cycleId);
    if (!reviewCycle) return objectives;

    const targetCycle = reviewCycle.cycles.find(
      (cycle) => cycle.order === parseInt(cycleOrder)
    );

    if (!targetCycle) return objectives;

    // Filter objectives by cycle date range based on assignment date
    return objectives.filter((obj) => {
      if (!obj.assignedAt) return false;
      const assignedDate = new Date(obj.assignedAt);
      const startDate = new Date(targetCycle.startDate);
      const endDate = new Date(targetCycle.endDate);

      return assignedDate >= startDate && assignedDate <= endDate;
    });
  } catch (error) {
    Logger.printError("Error filtering by review cycle: " + error);
    return objectives;
  }
};

// 1. GET /api/admin/objectives/summary
const getObjectivesSummary = async (req, res) => {
  try {
    const { quarter, cycle, employeeName, employeeId } = req.query;

    let query = {};

    // Filter by employee ID if provided (takes precedence over employeeName)
    if (employeeId) {
      query.assignedTo = employeeId;
    }
    // Filter by employee name if provided (fallback for admin interface)
    else if (employeeName) {
      const employee = await Employee.findOne({
        employeeName: { $regex: employeeName, $options: "i" },
      });
      if (employee) {
        query.assignedTo = employee._id;
      } else {
        // Return empty summary if employee not found
        return res.status(200).json({
          message: "Objectives summary fetched successfully",
          summary: {
            totalObjectives: 0,
            totalInProgress: 0,
            totalCompleted: 0,
            totalOverdue: 0,
            totalPendingReview: 0,
          },
        });
      }
    }

    // Only include assigned objectives (exclude templates where assignedTo is null)
    let objectives = await AssignedObjective.find({
      ...query,
      assignedTo: { $ne: null },
    })
      .populate("assignedTo", "employeeName")
      .populate("category", "name")
      .populate("assignedBy", "employeeName")
      .populate("progressHistory.updatedBy", "employeeName")
      .populate("pendingApprovals.requestedBy", "employeeName")
      .populate("pendingApprovals.approvedBy", "employeeName")
      .populate("templateId", "name");

    // Filter by cycle or quarter (for backward compatibility)
    if (cycle) {
      objectives = await filterByReviewCycle(objectives, cycle);
    } else if (quarter) {
      // Keep quarter filtering for backward compatibility
      const [year, q] = quarter.split(" Q");
      const targetYear = parseInt(year);
      const targetQuarter = parseInt(q);

      let startMonth, endMonth;
      if (targetQuarter === 1) {
        startMonth = 0;
        endMonth = 2;
      } else if (targetQuarter === 2) {
        startMonth = 3;
        endMonth = 5;
      } else if (targetQuarter === 3) {
        startMonth = 6;
        endMonth = 8;
      } else {
        startMonth = 9;
        endMonth = 11;
      }

      objectives = objectives.filter((obj) => {
        if (!obj.dueDate) return false;
        const date = new Date(obj.dueDate);
        return (
          date.getFullYear() === targetYear &&
          date.getMonth() >= startMonth &&
          date.getMonth() <= endMonth
        );
      });
    }

    const now = new Date();

    const summary = {
      totalObjectives: objectives.length,
      totalInProgress: objectives.filter((obj) => obj.status === 1).length,
      totalCompleted: objectives.filter((obj) => obj.status === 2).length,
      totalOverdue: objectives.filter(
        (obj) => obj.dueDate && new Date(obj.dueDate) < now && obj.status !== 2
      ).length,
      totalPendingReview: objectives.reduce((count, obj) => {
        return (
          count +
          (obj.pendingApprovals?.filter((pa) => pa.approvalStatus === "pending")
            .length || 0)
        );
      }, 0),
    };

    res.status(200).json({
      message: "Objectives summary fetched successfully",
      summary,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

// 2. GET /api/admin/objectives/by-status
const getObjectivesByStatus = async (req, res) => {
  try {
    const { quarter, cycle } = req.query;

    // Only include assigned objectives (exclude templates where assignedTo is null)
    let objectives = await AssignedObjective.find({ assignedTo: { $ne: null } })
      .populate("assignedTo", "employeeName")
      .populate("category", "name")
      .populate("assignedBy", "employeeName")
      .populate("progressHistory.updatedBy", "employeeName")
      .populate("pendingApprovals.requestedBy", "employeeName")
      .populate("pendingApprovals.approvedBy", "employeeName")
      .populate("templateId", "name");

    // Filter by cycle or quarter (for backward compatibility)
    if (cycle) {
      objectives = await filterByReviewCycle(objectives, cycle);
    } else if (quarter) {
      // Keep quarter filtering for backward compatibility
      const [year, q] = quarter.split(" Q");
      const targetYear = parseInt(year);
      const targetQuarter = parseInt(q);

      let startMonth, endMonth;
      if (targetQuarter === 1) {
        startMonth = 0;
        endMonth = 2;
      } else if (targetQuarter === 2) {
        startMonth = 3;
        endMonth = 5;
      } else if (targetQuarter === 3) {
        startMonth = 6;
        endMonth = 8;
      } else {
        startMonth = 9;
        endMonth = 11;
      }

      objectives = objectives.filter((obj) => {
        if (!obj.dueDate) return false;
        const date = new Date(obj.dueDate);
        return (
          date.getFullYear() === targetYear &&
          date.getMonth() >= startMonth &&
          date.getMonth() <= endMonth
        );
      });
    }

    const now = new Date();

    const completed = objectives.filter((obj) => obj.status === 2).length;
    const inProgress = objectives.filter((obj) => obj.status === 1).length;
    const overdue = objectives.filter(
      (obj) => obj.dueDate && new Date(obj.dueDate) < now && obj.status !== 2
    ).length;

    const total = completed + inProgress + overdue;

    const data = [
      {
        type: "Completed",
        value: total > 0 ? Math.round((completed / total) * 100) : 0,
        count: completed,
      },
      {
        type: "In Progress",
        value: total > 0 ? Math.round((inProgress / total) * 100) : 0,
        count: inProgress,
      },
      {
        type: "Overdue",
        value: total > 0 ? Math.round((overdue / total) * 100) : 0,
        count: overdue,
      },
    ];

    res.status(200).json({
      message: "Objectives by status fetched successfully",
      data,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

// 3. GET /api/admin/objectives/by-category
const getObjectivesByCategory = async (req, res) => {
  try {
    const { quarter, cycle } = req.query;

    // Only include assigned objectives (exclude templates where assignedTo is null)
    let objectives = await AssignedObjective.find({ assignedTo: { $ne: null } })
      .populate("category", "name")
      .populate("assignedTo", "employeeName")
      .populate("assignedBy", "employeeName")
      .populate("progressHistory.updatedBy", "employeeName")
      .populate("pendingApprovals.requestedBy", "employeeName")
      .populate("pendingApprovals.approvedBy", "employeeName")
      .populate("templateId", "name");

    // Filter by cycle or quarter (for backward compatibility)
    if (cycle) {
      objectives = await filterByReviewCycle(objectives, cycle);
    } else if (quarter) {
      // Keep quarter filtering for backward compatibility
      const [year, q] = quarter.split(" Q");
      const targetYear = parseInt(year);
      const targetQuarter = parseInt(q);

      let startMonth, endMonth;
      if (targetQuarter === 1) {
        startMonth = 0;
        endMonth = 2;
      } else if (targetQuarter === 2) {
        startMonth = 3;
        endMonth = 5;
      } else if (targetQuarter === 3) {
        startMonth = 6;
        endMonth = 8;
      } else {
        startMonth = 9;
        endMonth = 11;
      }

      objectives = objectives.filter((obj) => {
        if (!obj.dueDate) return false;
        const date = new Date(obj.dueDate);
        return (
          date.getFullYear() === targetYear &&
          date.getMonth() >= startMonth &&
          date.getMonth() <= endMonth
        );
      });
    }

    // Get all categories
    const categories = await ObjectiveCategory.find({});

    const categoryData = categories.map((category) => {
      const categoryObjectives = objectives.filter(
        (obj) =>
          obj.category &&
          obj.category.some(
            (cat) => cat._id.toString() === category._id.toString()
          )
      );

      const completed = categoryObjectives.filter(
        (obj) => obj.status === 2
      ).length;
      const total = categoryObjectives.length;
      const completion = total > 0 ? Math.round((completed / total) * 100) : 0;

      // Get top contributors for this category
      const employeeProgress = {};
      categoryObjectives.forEach((obj) => {
        if (obj.assignedTo && obj.assignedTo.employeeName) {
          const empName = obj.assignedTo.employeeName;
          if (!employeeProgress[empName]) {
            employeeProgress[empName] = { completed: 0, total: 0 };
          }
          employeeProgress[empName].total++;
          if (obj.status === 2) {
            employeeProgress[empName].completed++;
          }
        }
      });

      // Sort by completion rate and get top 3
      const topContributors = Object.entries(employeeProgress)
        .map(([name, progress]) => ({
          name,
          completionRate:
            progress.total > 0
              ? Math.round((progress.completed / progress.total) * 100)
              : 0,
        }))
        .sort((a, b) => b.completionRate - a.completionRate)
        .slice(0, 3)
        .map((item) => item.name);

      return {
        name: category.name,
        completion,
        completed,
        total,
        topContributors,
      };
    });

    res.status(200).json({
      message: "Objectives by category fetched successfully",
      categories: categoryData,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

// 4. GET /api/admin/employees/progress
const getEmployeesProgress = async (req, res) => {
  try {
    const { page = 1, limit = 10, quarter, cycle } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);
    const skip = (pageNum - 1) * limitNum;

    // Only include assigned objectives (exclude templates where assignedTo is null)
    let objectives = await AssignedObjective.find({ assignedTo: { $ne: null } })
      .populate("assignedTo", "employeeName reportingManager")
      .populate("assignedTo.reportingManager", "employeeName")
      .populate("assignedBy", "employeeName")
      .populate("category", "name")
      .populate("templateId", "name templateType")
      .populate("progressHistory.updatedBy", "employeeName")
      .populate("pendingApprovals.requestedBy", "employeeName")
      .populate("pendingApprovals.approvedBy", "employeeName");

    // Filter by cycle or quarter (for backward compatibility)
    if (cycle) {
      objectives = await filterByReviewCycle(objectives, cycle);
    } else if (quarter) {
      // Keep quarter filtering for backward compatibility
      const [year, q] = quarter.split(" Q");
      const targetYear = parseInt(year);
      const targetQuarter = parseInt(q);

      let startMonth, endMonth;
      if (targetQuarter === 1) {
        startMonth = 0;
        endMonth = 2;
      } else if (targetQuarter === 2) {
        startMonth = 3;
        endMonth = 5;
      } else if (targetQuarter === 3) {
        startMonth = 6;
        endMonth = 8;
      } else {
        startMonth = 9;
        endMonth = 11;
      }

      objectives = objectives.filter((obj) => {
        if (!obj.dueDate) return false;
        const date = new Date(obj.dueDate);
        return (
          date.getFullYear() === targetYear &&
          date.getMonth() >= startMonth &&
          date.getMonth() <= endMonth
        );
      });
    }

    // Group objectives by employee
    const employeeData = {};
    objectives.forEach((obj) => {
      if (obj.assignedTo && obj.assignedTo.employeeName) {
        const empName = obj.assignedTo.employeeName;
        if (!employeeData[empName]) {
          employeeData[empName] = {
            employeeName: empName,
            totalObjectives: 0,
            completed: 0,
            inProgress: 0,
            objectives: [],
          };
        }
        employeeData[empName].totalObjectives++;

        // Include complete objective data for ViewObjectiveModal functionality
        const completeObjectiveData = {
          _id: obj._id,
          name: obj.name,
          description: obj.description,
          status: obj.status,
          dueDate: obj.dueDate,
          priority: obj.priority,
          category: obj.category,
          kpis: obj.kpis,
          // Assignment information
          assignedTo: obj.assignedTo,
          assignedBy: obj.assignedBy,
          assignedAt: obj.assignedAt,
          lastProgressUpdate: obj.lastProgressUpdate,
          // Template information
          templateId: obj.templateId,
          // Timestamps
          createdAt: obj.createdAt,
          updatedAt: obj.updatedAt,
          // Progress history with complete KPI snapshots
          progressHistory: obj.progressHistory || [],
          // Complete pending approvals with all fields
          pendingApprovals: obj.pendingApprovals || [],
        };

        employeeData[empName].objectives.push(completeObjectiveData);

        if (obj.status === 2) {
          employeeData[empName].completed++;
        } else if (obj.status === 1) {
          employeeData[empName].inProgress++;
        }
      }
    });

    // Calculate completion rates and determine status
    const employeeProgress = Object.values(employeeData).map((emp) => {
      const completionRate =
        emp.totalObjectives > 0
          ? Math.round((emp.completed / emp.totalObjectives) * 100)
          : 0;

      let status = "Not Started";
      if (emp.completed > 0) {
        status =
          emp.completed === emp.totalObjectives ? "Completed" : "Inprogress";
      } else if (emp.inProgress > 0) {
        status = "Inprogress";
      }

      return {
        key: emp.employeeName, // Using employeeName as key for now
        employeeName: emp.employeeName,
        totalObjectives: emp.totalObjectives,
        completed: emp.completed,
        inProgress: emp.inProgress,
        completionRate,
        status,
        objectives: emp.objectives, // Include detailed objectives data
      };
    });

    // Sort by completion rate (descending) for pagination
    employeeProgress.sort((a, b) => b.completionRate - a.completionRate);

    // Paginate
    const total = employeeProgress.length;
    const paginatedData = employeeProgress.slice(skip, skip + limitNum);

    res.status(200).json({
      message: "Employee progress fetched successfully",
      employees: paginatedData,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        pages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

// 5. GET /api/admin/objectives/available-quarters
const getAvailableQuarters = async (req, res) => {
  try {
    const currentYear = new Date().getFullYear();
    const currentMonth = new Date().getMonth() + 1;

    // Generate all quarters for current year
    const allQuarters = [
      `${currentYear} Q1`,
      `${currentYear} Q2`,
      `${currentYear} Q3`,
      `${currentYear} Q4`,
    ];

    // Determine current quarter
    let currentQuarter;
    if (currentMonth >= 1 && currentMonth <= 3)
      currentQuarter = `${currentYear} Q1`;
    else if (currentMonth >= 4 && currentMonth <= 6)
      currentQuarter = `${currentYear} Q2`;
    else if (currentMonth >= 7 && currentMonth <= 9)
      currentQuarter = `${currentYear} Q3`;
    else currentQuarter = `${currentYear} Q4`;

    res.status(200).json({
      message: "Available quarters fetched successfully",
      quarters: allQuarters,
      currentQuarter,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

// 6. GET /api/admin/objectives/user-summary
const getUserObjectivesSummary = async (req, res) => {
  try {
    const { quarter, cycle } = req.query;

    // Get current user ID from request (set by verifyToken middleware)
    const currentEmployeeId = req.user?.empId || req.user?.id;

    if (!currentEmployeeId) {
      return res.status(401).json({ message: "User not authenticated" });
    }

    // Only include objectives assigned to the current user
    let objectives = await AssignedObjective.find({
      assignedTo: currentEmployeeId,
    })
      .populate("assignedTo", "employeeName")
      .populate("assignedBy", "employeeName")
      .populate("category", "name")
      .populate("templateId", "name");

    // Filter by cycle or quarter (for backward compatibility)
    if (cycle) {
      objectives = await filterByReviewCycle(objectives, cycle);
    } else if (quarter) {
      // Keep quarter filtering for backward compatibility
      const [year, q] = quarter.split(" Q");
      const targetYear = parseInt(year);
      const targetQuarter = parseInt(q);

      let startMonth, endMonth;
      if (targetQuarter === 1) {
        startMonth = 0;
        endMonth = 2;
      } else if (targetQuarter === 2) {
        startMonth = 3;
        endMonth = 5;
      } else if (targetQuarter === 3) {
        startMonth = 6;
        endMonth = 8;
      } else {
        startMonth = 9;
        endMonth = 11;
      }

      objectives = objectives.filter((obj) => {
        if (!obj.dueDate) return false;
        const date = new Date(obj.dueDate);
        return (
          date.getFullYear() === targetYear &&
          date.getMonth() >= startMonth &&
          date.getMonth() <= endMonth
        );
      });
    }

    const now = new Date();

    const summary = {
      totalObjectives: objectives.filter((obj) => obj.status === 0).length,
      totalInProgress: objectives.filter((obj) => obj.status === 1).length,
      totalCompleted: objectives.filter((obj) => obj.status === 2).length,
      totalOverdue: objectives.filter(
        (obj) => obj.dueDate && new Date(obj.dueDate) < now && obj.status !== 2
      ).length,
      totalPendingReview: objectives.reduce((count, obj) => {
        return (
          count +
          (obj.pendingApprovals?.filter((pa) => pa.approvalStatus === "pending")
            .length || 0)
        );
      }, 0),
    };

    res.status(200).json({
      message: "User objectives summary fetched successfully",
      summary,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

module.exports = {
  getObjectivesSummary,
  getObjectivesByStatus,
  getObjectivesByCategory,
  getEmployeesProgress,
  getAvailableQuarters,
  getUserObjectivesSummary,
};
