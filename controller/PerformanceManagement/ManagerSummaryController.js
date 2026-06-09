const { AssignedObjective } = require("../../model/PerformanceManagement/AssignedObjective");
const {
  ObjectiveCategory,
} = require("../../model/PerformanceManagement/ObjectiveCategory");
const { Employee } = require("../../model/Employee/Employee");
const {
  ReviewCycle,
} = require("../../model/PerformanceManagement/ReviewCycle");
const Logger = require("./../../../logger")("ManagerSummaryController.js");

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

    // Filter objectives by cycle date range based on creation date
    return objectives.filter((obj) => {
      if (!obj.createdAt) return false;
      const createdDate = new Date(obj.createdAt);
      const startDate = new Date(targetCycle.startDate);
      const endDate = new Date(targetCycle.endDate);

      return createdDate >= startDate && createdDate <= endDate;
    });
  } catch (error) {
    Logger.printError("Error filtering by review cycle: " + error);
    return objectives;
  }
};

// Helper function to get manager's team members
const getManagerTeamMembers = async (managerEmployeeId) => {
  try {
    const teamMembers = await Employee.find({
      reportingManager: managerEmployeeId,
      status: "working",
    }).select("_id employeeName email");

    return teamMembers;
  } catch (error) {
    Logger.printError("Error fetching manager team members: " + error);
    return [];
  }
};

// 1. GET /api/objective/manager/summary
const getManagerObjectivesSummary = async (req, res) => {
  try {
    const { quarter, cycle } = req.query;
    const currentEmployeeId = req.user?.empId;

    if (!currentEmployeeId) {
      return res.status(401).json({ message: "Manager not authenticated" });
    }

    // Get manager's team members
    const teamMembers = await getManagerTeamMembers(currentEmployeeId);
    const teamMemberIds = teamMembers.map((member) => member._id);

    if (teamMemberIds.length === 0) {
      return res.status(200).json({
        message: "Manager objectives summary fetched successfully",
        summary: {
          totalObjectives: 0,
          totalInProgress: 0,
          totalCompleted: 0,
          totalOverdue: 0,
          totalPendingReview: 0,
        },
      });
    }

    let objectives = await AssignedObjective.find({
      assignedTo: { $in: teamMemberIds },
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
      totalAssignedObjectives: objectives.length,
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
      message: "Manager objectives summary fetched successfully",
      summary,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

// 2. GET /api/objective/manager/by-status
const getManagerObjectivesByStatus = async (req, res) => {
  try {
    const { quarter, cycle } = req.query;
    const currentEmployeeId = req.user?.empId;

    if (!currentEmployeeId) {
      return res.status(401).json({ message: "Manager not authenticated" });
    }

    // Get manager's team members
    const teamMembers = await getManagerTeamMembers(currentEmployeeId);
    const teamMemberIds = teamMembers.map((member) => member._id);

    let objectives = await AssignedObjective.find({
      assignedTo: { $in: teamMemberIds },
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

    const notStarted = objectives.filter((obj) => obj.status === 0).length;
    const inProgress = objectives.filter((obj) => obj.status === 1).length;
    const completed = objectives.filter((obj) => obj.status === 2).length;
    const pendingApprovals = objectives.reduce((count, obj) => {
      return (
        count +
        (obj.pendingApprovals?.filter((pa) => pa.approvalStatus === "pending")
          .length || 0)
      );
    }, 0);

    const total = notStarted + inProgress + completed + pendingApprovals;

    const data = [
      {
        type: "Not Started",
        value: total > 0 ? Math.round((notStarted / total) * 100) : 0,
        count: notStarted,
      },
      {
        type: "In Progress",
        value: total > 0 ? Math.round((inProgress / total) * 100) : 0,
        count: inProgress,
      },
      {
        type: "Completed",
        value: total > 0 ? Math.round((completed / total) * 100) : 0,
        count: completed,
      },
      {
        type: "Pending Approvals",
        value: total > 0 ? Math.round((pendingApprovals / total) * 100) : 0,
        count: pendingApprovals,
      },
    ];

    res.status(200).json({
      message: "Manager objectives by status fetched successfully",
      data,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

// 3. GET /api/objective/manager/by-category
const getManagerObjectivesByCategory = async (req, res) => {
  try {
    const { quarter, cycle } = req.query;
    const currentEmployeeId = req.user?.empId;

    if (!currentEmployeeId) {
      return res.status(401).json({ message: "Manager not authenticated" });
    }

    // Get manager's team members
    const teamMembers = await getManagerTeamMembers(currentEmployeeId);
    const teamMemberIds = teamMembers.map((member) => member._id);

    let objectives = await AssignedObjective.find({
      assignedTo: { $in: teamMemberIds },
    })
      .populate("category", "name")
      .populate("assignedTo", "employeeName")
      .populate("assignedBy", "employeeName")
      .populate("templateId", "name")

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

      return {
        category: category.name,
        progress: completion,
      };
    });

    res.status(200).json({
      message: "Manager objectives by category fetched successfully",
      categories: categoryData,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

// 4. GET /api/objective/manager/employees/progress
const getManagerEmployeesProgress = async (req, res) => {
  try {
    const { page = 1, limit = 10, quarter, cycle } = req.query;
    const currentEmployeeId = req.user?.empId;

    if (!currentEmployeeId) {
      return res.status(401).json({ message: "Manager not authenticated" });
    }

    // Get manager's team members
    const teamMembers = await getManagerTeamMembers(currentEmployeeId);
    const teamMemberIds = teamMembers.map((member) => member._id);

    let objectives = await AssignedObjective.find({
      assignedTo: { $in: teamMemberIds },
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
            notStarted: 0,
            overdue: 0,
          };
        }
        employeeData[empName].totalObjectives++;

        if (obj.status === 2) {
          employeeData[empName].completed++;
        } else if (obj.status === 1) {
          employeeData[empName].inProgress++;
        } else {
          employeeData[empName].notStarted++;
        }

        // Check if overdue
        if (
          obj.dueDate &&
          new Date(obj.dueDate) < new Date() &&
          obj.status !== 2
        ) {
          employeeData[empName].overdue++;
        }
      }
    });

    // Calculate completion rates
    const employeeProgress = Object.values(employeeData).map((emp) => {
      const completionRate =
        emp.totalObjectives > 0
          ? Math.round((emp.completed / emp.totalObjectives) * 100)
          : 0;

      return {
        key: emp.employeeName,
        employeeName: emp.employeeName,
        totalObjectives: emp.totalObjectives,
        completed: emp.completed,
        inProgress: emp.inProgress,
        notStarted: emp.notStarted,
        overdue: emp.overdue,
        completionRate,
      };
    });

    // Sort by completion rate (descending) for pagination
    employeeProgress.sort((a, b) => b.completionRate - a.completionRate);

    res.status(200).json({
      message: "Manager employees progress fetched successfully",
      employees: employeeProgress,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

// 5. GET /api/objective/manager/employees/at-risk
const getManagerEmployeesAtRisk = async (req, res) => {
  try {
    const { quarter, cycle } = req.query;
    const currentEmployeeId = req.user?.empId;

    if (!currentEmployeeId) {
      return res.status(401).json({ message: "Manager not authenticated" });
    }

    // Get manager's team members
    const teamMembers = await getManagerTeamMembers(currentEmployeeId);
    const teamMemberIds = teamMembers.map((member) => member._id);

    let objectives = await AssignedObjective.find({
      assignedTo: { $in: teamMemberIds },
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
    const employeeRiskData = {};

    objectives.forEach((obj) => {
      if (obj.assignedTo && obj.assignedTo.employeeName) {
        const empName = obj.assignedTo.employeeName;
        if (!employeeRiskData[empName]) {
          employeeRiskData[empName] = {
            employeeName: empName,
            totalObjectives: 0,
            completed: 0,
            overdue: 0,
            completionRate: 0,
          };
        }
        employeeRiskData[empName].totalObjectives++;

        if (obj.status === 2) {
          employeeRiskData[empName].completed++;
        }

        // Check if overdue
        if (obj.dueDate && new Date(obj.dueDate) < now && obj.status !== 2) {
          employeeRiskData[empName].overdue++;
        }
      }
    });

    // Calculate completion rates and filter at-risk employees
    const atRiskEmployees = Object.values(employeeRiskData)
      .map((emp) => {
        const completionRate =
          emp.totalObjectives > 0
            ? Math.round((emp.completed / emp.totalObjectives) * 100)
            : 0;

        return {
          id: emp.employeeName, // Using name as ID for now
          name: emp.employeeName,
          completionRate,
          overdueObjectives: emp.overdue,
        };
      })
      .filter((emp) => emp.completionRate < 70 || emp.overdueObjectives > 0) // At-risk criteria
      .sort((a, b) => a.completionRate - b.completionRate); // Sort by completion rate (ascending)

    res.status(200).json({
      message: "Manager employees at risk fetched successfully",
      employees: atRiskEmployees,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

module.exports = {
  getManagerObjectivesSummary,
  getManagerObjectivesByStatus,
  getManagerObjectivesByCategory,
  getManagerEmployeesProgress,
  getManagerEmployeesAtRisk,
};
