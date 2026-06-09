const {
  AssignedObjective,
} = require("../../model/PerformanceManagement/AssignedObjective");
const {
  ObjectiveTemplate,
} = require("../../model/PerformanceManagement/ObjectiveTemplate");
const { Employee } = require("../../model/Employee/Employee");
const { sendAssignedObjectiveEmail } = require("../../service/mailService");
const { convertToObjectId } = require("../../Utils");
const mongoose = require("mongoose");
const Logger = require("./../../../logger")("AssignedObjectiveController.js");
const {
  PerformanceManagementSetting,
} = require("../../model/PerformanceManagement/Settings/PerformanceManagementSetting");

// Helper function to validate category linking
const validateCategoryLinking = async (employeeId, categoryIds) => {
  const settings = await PerformanceManagementSetting.findOne({});

  if (
    !settings ||
    !settings.objectives ||
    !settings.objectives.categoryLinking
  ) {
    return { valid: true };
  }

  const { selectionMode, maxCategories } = settings.objectives.categoryLinking;

  const existingObjectives = await AssignedObjective.find({
    assignedTo: employeeId,
  }).populate("category");

  if (selectionMode === "Single") {
    const existingCategories = existingObjectives.flatMap((obj) =>
      obj.category ? obj.category.map((cat) => cat._id.toString()) : []
    );

    const hasConflict = categoryIds.some((newCategoryId) =>
      existingCategories.includes(newCategoryId.toString())
    );

    if (hasConflict) {
      return {
        valid: false,
        message:
          "One or more categories are already linked to objectives. Selection mode is set to 'Single'.",
      };
    }
  }

  if (selectionMode === "Multiple" && maxCategories) {
    const uniqueCategories = new Set(
      existingObjectives.flatMap((obj) =>
        obj.category ? obj.category.map((cat) => cat._id.toString()) : []
      )
    );

    const newUniqueCategories = new Set([...uniqueCategories]);
    categoryIds.forEach((categoryId) => {
      newUniqueCategories.add(categoryId.toString());
    });

    if (newUniqueCategories.size > maxCategories) {
      return {
        valid: false,
        message: `Maximum ${maxCategories} categories allowed per employee. Current: ${uniqueCategories.size}, Attempting: ${newUniqueCategories.size}`,
      };
    }
  }

  return { valid: true };
};

const assignObjective = async (req, res) => {
  try {
    const { templateId, employeeIds, priority, dueDate, kpis, reviewCycle } =
      req.body;

    // Validate required fields
    if (
      !templateId ||
      !employeeIds ||
      !Array.isArray(employeeIds) ||
      employeeIds.length === 0
    ) {
      return res.status(400).json({
        message: "Template ID and at least one employee are required",
      });
    }

    if (!priority || !dueDate) {
      return res.status(400).json({
        message: "Priority and due date are required",
      });
    }

    // Get the template
    const template = await ObjectiveTemplate.findById(templateId)
      .populate("category", ["name"])
      .populate("createdBy", ["employeeName"]);

    if (!template) {
      return res.status(404).json({ message: "Template not found" });
    }

    // Validate category linking for each employee
    if (template.category && template.category.length > 0) {
      const categoryIds = template.category.map((cat) => cat._id.toString());

      for (const employeeId of employeeIds) {
        const validation = await validateCategoryLinking(
          employeeId,
          categoryIds
        );
        if (!validation.valid) {
          return res.status(400).json({
            message: validation.message,
            error: "CATEGORY_LINKING_VIOLATION",
          });
        }
      }
    }

    // Create assigned objectives for all employees
    const assignments = employeeIds.map((employeeId) => ({
      templateId,
      assignedTo: employeeId,
      assignedBy: req.user?.empId,
      name: template.name,
      description: template.description,
      category: template.category,
      priority,
      dueDate: new Date(dueDate),
      kpis: kpis || template.kpis || [],
      reviewCycle: reviewCycle || {},
    }));

    const savedAssignments = await AssignedObjective.insertMany(assignments);

    // Increment template usage count
    const { incrementUsageCount } = require("./ObjectiveTemplateController");
    await incrementUsageCount(templateId);

    // Send email notifications
    // await Promise.all(
    //   employeeIds.map(async (employeeId) => {
    //     const employee = await Employee.findById(employeeId);
    //     if (employee) {
    //       const assignedObjectiveEmailModel = {
    //         name: employee.employeeName,
    //         objectiveName: template.name,
    //         email: employee.email,
    //       };
    //       await sendAssignedObjectiveEmail(assignedObjectiveEmailModel);
    //     }
    //   })
    // );

    // Populate response
    const populatedAssignments = await AssignedObjective.find({
      _id: { $in: savedAssignments.map((assignment) => assignment._id) },
    })
      .populate("assignedTo", ["employeeName"])
      .populate("assignedBy", ["employeeName"])
      .populate("category", ["name"])
      .populate("templateId", ["name"]);

    res.status(200).json({
      message: "Objective(s) assigned successfully",
      assignments: populatedAssignments,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const getAssignedObjectives = async (req, res) => {
  try {
    const { employeeId, assignedBy, cycle, status } = req.query;
    const currentUserRole = req.user?.role;
    const currentEmployeeId = req.user?.empId;

    let query = {};

    if (employeeId) {
      query.assignedTo = mongoose.Types.ObjectId(employeeId);
    }

    if (assignedBy) {
      query.assignedBy = mongoose.Types.ObjectId(assignedBy);
    }

    if (status !== undefined) {
      query.status = parseInt(status);
    }

    // For managers, filter to show only their team's objectives
    // (direct reports) or objectives they assigned themselves
    if (currentUserRole === "MANAGER") {
      const directReports = await Employee.find({
        reportingManager: currentEmployeeId
      }).select('_id');

      const directReportIds = directReports.map(emp => emp._id);

      // Show objectives assigned TO direct reports OR BY the manager themselves
      query.$or = [
        { assignedTo: { $in: directReportIds } },
        { assignedBy: mongoose.Types.ObjectId(currentEmployeeId) }
      ];
    }

    let assignments = await AssignedObjective.find(query)
      .populate({
        path: "assignedTo",
        populate: {
          path: "reportingManager",
          select: "employeeName",
        },
      })
      .populate("assignedBy", ["employeeName"])
      .populate("category", ["name"])
      .populate("templateId", ["name", "templateType"])
      .populate("progressHistory.updatedBy", ["employeeName"])
      .populate("pendingApprovals.requestedBy", ["employeeName"])
      .sort({ createdAt: -1 });

    // Filter by cycle if provided
    if (cycle) {
      const ReviewCycle =
        require("../../model/PerformanceManagement/ReviewCycle").ReviewCycle;
      const [cycleId, cycleOrder] = cycle.split("_");

      if (cycleId && cycleOrder) {
        try {
          const reviewCycle = await ReviewCycle.findById(cycleId);
          if (reviewCycle) {
            const targetCycle = reviewCycle.cycles.find(
              (cycle) => cycle.order === parseInt(cycleOrder)
            );

            if (targetCycle) {
              assignments = assignments.filter((assignment) => {
                if (!assignment.assignedAt) return false;
                const assignedDate = new Date(assignment.assignedAt);
                const startDate = new Date(targetCycle.startDate);
                const endDate = new Date(targetCycle.endDate);

                return assignedDate >= startDate && assignedDate <= endDate;
              });
            }
          }
        } catch (error) {
          Logger.printError("Error filtering by review cycle: " + error);
        }
      }
    }

    res.status(200).json({
      message: "Assigned objectives fetched successfully",
      assignments,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const getAssignedObjectiveById = async (req, res) => {
  try {
    const { id } = req.params;

    const assignment = await AssignedObjective.findById(id)
      .populate({
        path: "assignedTo",
        populate: {
          path: "reportingManager",
          select: "employeeName",
        },
      })
      .populate("assignedBy", ["employeeName"])
      .populate("category", ["name"])
      .populate("templateId", ["name", "templateType"])
      .populate("progressHistory.updatedBy", ["employeeName"])
      .populate("pendingApprovals.requestedBy", ["employeeName"]);

    if (!assignment) {
      return res.status(404).json({ message: "Assigned objective not found" });
    }
    res.status(200).json({
      message: "Assigned objective fetched successfully",
      assignment,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const updateAssignedObjective = async (req, res) => {
  try {
    const { id } = req.params;
    const currentUserRole = req.user?.role;
    const currentEmployeeId = req.user?.id;

    const existingAssignment = await AssignedObjective.findById(id);
    if (!existingAssignment) {
      return res.status(404).json({ message: "Assigned objective not found" });
    }

    // Permission check
    if (currentUserRole !== "ADMIN" && currentUserRole !== "MANAGER") {
      // Employee can only edit their own assignments and only certain fields
      if (
        existingAssignment.assignedTo?.toString() !==
        currentEmployeeId?.toString()
      ) {
        return res.status(403).json({
          message: "You can only edit your own objectives",
        });
      }

      // For employees, restrict which fields can be updated
      const allowedFields = ["name", "description", "kpis"];
      const updateData = { ...req.body };

      const restrictedFields = [
        "templateId",
        "assignedTo",
        "assignedBy",
        "category",
        "priority",
        "dueDate",
        "status",
        "reviewCycle",
      ];
      restrictedFields.forEach((field) => {
        if (updateData.hasOwnProperty(field)) {
          delete updateData[field];
        }
      });

      // Only keep allowed fields
      const filteredUpdateData = {};
      allowedFields.forEach((field) => {
        if (updateData.hasOwnProperty(field)) {
          filteredUpdateData[field] = updateData[field];
        }
      });

      req.body = filteredUpdateData;
    }

    const updateData = { ...req.body };

    // Update last progress update timestamp
    if (updateData.kpis || updateData.status !== undefined) {
      updateData.lastProgressUpdate = new Date();
    }

    const updatedAssignment = await AssignedObjective.findByIdAndUpdate(
      id,
      updateData,
      { new: true }
    )
      .populate("assignedTo", ["employeeName"])
      .populate("assignedBy", ["employeeName"])
      .populate("category", ["name"])
      .populate("templateId", ["name"]);

    res.status(200).json({
      message: "Assigned objective updated successfully",
      assignment: updatedAssignment,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const deleteAssignedObjective = async (req, res) => {
  try {
    const { id } = req.params;
    const currentUserRole = req.user?.role;
    const currentEmployeeId = req.user?.id;

    const existingAssignment = await AssignedObjective.findById(id);
    if (!existingAssignment) {
      return res.status(404).json({ message: "Assigned objective not found" });
    }

    // Permission check - only admins and managers can delete assignments
    if (currentUserRole !== "ADMIN" && currentUserRole !== "MANAGER") {
      return res.status(403).json({
        message: "You don't have permission to delete assigned objectives",
      });
    }

    await AssignedObjective.findByIdAndDelete(id);
    res
      .status(200)
      .json({ message: "Assigned objective deleted successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const updateProgress = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, progress, kpis, kpiProgress } = req.body;

    const currentAssignment = await AssignedObjective.findById(id)
      .populate("assignedTo", "employeeName reportingManager")
      .populate("templateId", "name");

    if (!currentAssignment) {
      return res.status(404).json({ message: "Assigned objective not found" });
    }

    // Get the assigned employee's reporting manager
    const assignedEmployee = currentAssignment.assignedTo;
    let reportingManagerId = null;

    if (assignedEmployee && assignedEmployee.reportingManager) {
      reportingManagerId = assignedEmployee.reportingManager;
    }

    // Prepare KPI data - handle both individual kpiProgress and full kpis array
    let kpiData = [];

    if (kpiProgress && Array.isArray(kpiProgress)) {
      // Individual KPI progress updates
      kpiData = currentAssignment.kpis.map((kpi) => {
        const progressUpdate = kpiProgress.find((p) => p.id === kpi.id);
        if (progressUpdate) {
          // Handle different KPI types
          if (kpi.ratingType === "rating") {
            // For rating KPIs, only update rating fields, never set progress or achievedNumber
            const updatedKpi = {
              ...kpi.toObject(),
              currentRating:
                progressUpdate.currentRating !== undefined
                  ? progressUpdate.currentRating
                  : kpi.currentRating,
              targetRating: progressUpdate.targetRating || kpi.targetRating,
              allowDecimal:
                progressUpdate.allowDecimal !== undefined
                  ? progressUpdate.allowDecimal
                  : kpi.allowDecimal,
            };
            // Ensure no progress or achievedNumber for rating KPIs
            delete updatedKpi.progress;
            delete updatedKpi.achievedNumber;
            return updatedKpi;
          } else {
            // For numeric KPIs, handle progress and achievedNumber
            let calculatedAchievedNumber = kpi.achievedNumber || 0;

            // If KPI has a target number and is numeric, calculate achieved number
            if (
              kpi.targetNumber &&
              kpi.targetNumber > 0 &&
              progressUpdate.progress !== undefined
            ) {
              calculatedAchievedNumber = Math.round(
                (progressUpdate.progress / 100) * kpi.targetNumber
              );
            }

            // Use provided achieved number if it exists, otherwise use calculated one
            const finalAchievedNumber =
              progressUpdate.achievedNumber || calculatedAchievedNumber;

            const updatedKpi = {
              ...kpi.toObject(),
              progress: progressUpdate.progress,
              achievedNumber: finalAchievedNumber,
            };
            // Ensure no rating fields for numeric KPIs
            delete updatedKpi.currentRating;
            delete updatedKpi.targetRating;
            delete updatedKpi.allowDecimal;
            return updatedKpi;
          }
        }
        return kpi;
      });
    } else if (kpis && Array.isArray(kpis)) {
      // Full KPI array update (backward compatibility) - also calculate achieved numbers if not provided
      kpiData = kpis.map((kpi) => {
        if (kpi.ratingType === "rating") {
          // For rating KPIs, ensure no progress or achievedNumber fields
          const updatedKpi = { ...kpi };
          delete updatedKpi.progress;
          delete updatedKpi.achievedNumber;
          return updatedKpi;
        } else {
          // For numeric KPIs, calculate achieved number if not provided
          if (
            kpi.achievedNumber === undefined &&
            kpi.progress !== undefined &&
            kpi.targetNumber &&
            kpi.targetNumber > 0
          ) {
            kpi.achievedNumber = Math.round(
              (kpi.progress / 100) * kpi.targetNumber
            );
          }
          return kpi;
        }
      });
    } else {
      // Use current KPIs if no updates provided
      kpiData = currentAssignment.kpis;
    }

    // Calculate overall progress from KPI progresses if not explicitly provided
    let calculatedProgress = progress;
    if (calculatedProgress === undefined) {
      if (kpiData.length > 0) {
        // Use same logic as virtual method
        const kpisWithTargets = kpiData.filter(
          (kpi) => kpi.targetNumber && kpi.targetNumber > 0
        );
        if (kpisWithTargets.length > 0) {
          const totalWeight = kpisWithTargets.reduce(
            (sum, kpi) => sum + kpi.targetNumber,
            0
          );
          const weightedProgress = kpisWithTargets.reduce((sum, kpi) => {
            return sum + (kpi.progress || 0) * kpi.targetNumber;
          }, 0);
          calculatedProgress = Math.round(weightedProgress / totalWeight);
        } else {
          const totalProgress = kpiData.reduce(
            (sum, kpi) => sum + (kpi.progress || 0),
            0
          );
          calculatedProgress = Math.round(totalProgress / kpiData.length);
        }
      } else {
        calculatedProgress = status === 2 ? 100 : status === 1 ? 50 : 0;
      }
    }

    // Create pending approval entry
    const pendingApproval = {
      status: status,
      requestedBy: req.user?.id || currentAssignment.assignedTo,
      kpis: kpiData,
      approvalTargets: {
        admins: true,
        reportingManager: reportingManagerId,
      },
    };

    const updatedAssignment = await AssignedObjective.findByIdAndUpdate(
      id,
      {
        $push: { pendingApprovals: pendingApproval },
        lastProgressUpdate: new Date(),
      },
      { new: true }
    )
      .populate("assignedTo", ["employeeName", "reportingManager"])
      .populate("assignedBy", ["employeeName"])
      .populate("category", ["name"])
      .populate("templateId", ["name"])
      .populate("pendingApprovals.requestedBy", ["employeeName"]);

    res.status(200).json({
      message: "Progress update submitted for approval",
      assignment: updatedAssignment,
      approvalTargets: {
        sentToAdmins: true,
        sentToReportingManager: !!reportingManagerId,
      },
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const getPendingApprovals = async (req, res) => {
  try {
    const currentUserEmail = req.user?.email;
    const currentUserRole = req.user?.role;
    const currentEmployeeId = req.user?.empId;
    const { cycle, page = 1, limit = 3 } = req.query;

    if (!currentUserEmail) {
      return res.status(401).json({ message: "User not authenticated" });
    }

    const pageNum = parseInt(page) || 1;
    const limitNum = parseInt(limit) || 3;
    const skip = (pageNum - 1) * limitNum;

    let assignments;

    if (currentUserRole === "ADMIN") {
      assignments = await AssignedObjective.find({
        "pendingApprovals.approvalStatus": "pending",
      })
        .select(
          "name assignedTo assignedBy templateId pendingApprovals category dueDate"
        )
        .populate("assignedTo", ["employeeName", "reportingManager"])
        .populate("assignedBy", ["employeeName"])
        .populate("templateId", ["name"])
        .populate("category", ["name"])
        .populate("pendingApprovals.requestedBy", ["employeeName"]);
    } else {
      // Find all employees that report to current user
      const employeesUnderManager = await Employee.find({
        reportingManager: currentEmployeeId,
      }).select("_id employeeName");

      const employeeIdsUnderManager = employeesUnderManager.map(
        (emp) => emp._id
      );

      assignments = await AssignedObjective.find({
        "pendingApprovals.approvalStatus": "pending",
        $or: [
          { assignedTo: { $in: employeeIdsUnderManager } },
          { "assignedTo.reportingManager": currentEmployeeId },
        ],
      })
        .select(
          "name assignedTo assignedBy templateId pendingApprovals category dueDate"
        )
        .populate("assignedTo", ["employeeName", "reportingManager"])
        .populate("assignedBy", ["employeeName"])
        .populate("templateId", ["name"])
        .populate("category", ["name"])
        .populate("pendingApprovals.requestedBy", ["employeeName"]);
    }

    // Filter by cycle if provided
    if (cycle) {
      const [cycleId, cycleOrder] = cycle.split("_");

      if (cycleId && cycleOrder) {
        try {
          const ReviewCycle =
            require("../../model/PerformanceManagement/ReviewCycle").ReviewCycle;
          const reviewCycle = await ReviewCycle.findById(cycleId);

          if (reviewCycle) {
            const targetCycle = reviewCycle.cycles.find(
              (cycle) => cycle.order === parseInt(cycleOrder)
            );

            if (targetCycle) {
              const startDate = new Date(targetCycle.startDate);
              const endDate = new Date(targetCycle.endDate);

              assignments = assignments.filter((assignment) => {
                return assignment.pendingApprovals.some((approval) => {
                  if (approval.approvalStatus !== "pending") return false;
                  if (!approval.requestedAt) return false;

                  const requestedDate = new Date(approval.requestedAt);
                  return requestedDate >= startDate && requestedDate <= endDate;
                });
              });
            }
          }
        } catch (error) {
          Logger.printError("Error filtering by review cycle: " + error);
        }
      }
    }

    // Group pending approvals by objectiveId FIRST
    const groupedApprovals = {};
    assignments.forEach((assignment) => {
      assignment.pendingApprovals.forEach((approval, index) => {
        if (approval.approvalStatus === "pending") {
          const objectiveId = assignment._id.toString();
          if (!groupedApprovals[objectiveId]) {
            groupedApprovals[objectiveId] = {
              objectiveId: assignment._id,
              objectiveName:
                assignment.name ||
                assignment.templateId?.name ||
                "Unnamed Objective",
              employeeName:
                assignment.assignedTo?.employeeName || "Unknown Employee",
              managerName:
                assignment.assignedBy?.employeeName || "Unknown Manager",
              requestedBy: approval.requestedBy?.employeeName || "Unknown User",
              category: assignment.category,
              approvals: [],
            };
          }
          groupedApprovals[objectiveId].approvals.push({
            id: `${assignment._id}_${index}`,
            objectiveId: assignment._id,
            objectiveName:
              assignment.name ||
              assignment.templateId?.name ||
              "Unnamed Objective",
            employeeName:
              assignment.assignedTo?.employeeName || "Unknown Employee",
            managerName:
              assignment.assignedBy?.employeeName || "Unknown Manager",
            requestedBy: approval.requestedBy?.employeeName || "Unknown User",
            progress: 0,
            status: approval.status || 0,
            requestedAt: approval.requestedAt,
            approvalIndex: index,
            category: assignment.category,
            kpis: approval.kpis || [],
          });
        }
      });
    });

    // Convert to array and paginate at group level
    const groupedArray = Object.values(groupedApprovals);
    const total = groupedArray.length;
    const paginatedGroups = groupedArray.slice(skip, skip + limitNum);

    // Flatten each group's approvals for frontend compatibility
    const paginatedApprovals = [];
    paginatedGroups.forEach((group) => {
      paginatedApprovals.push(...group.approvals);
    });

    res.status(200).json({
      message: "Pending approvals fetched successfully",
      pendingApprovals: paginatedApprovals,
      currentUserRole: currentUserRole,
      pagination: {
        total,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(total / limitNum),
      },
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      message: "Internal server error",
      error: error.message,
      stack: process.env.NODE_ENV === "development" ? error.stack : undefined,
    });
  }
};

const approvePendingUpdate = async (req, res) => {
  const { id } = req.params; // AssignedObjective ID
  const { approvalIndex, rejectionReason } = req.body;
  const { action } = req.query; // 'approve' or 'reject'

  try {
    const assignedObjective = await AssignedObjective.findById(id);
    if (!assignedObjective) {
      return res.status(404).json({ message: "Assigned objective not found" });
    }

    const pendingApproval = assignedObjective.pendingApprovals[approvalIndex];
    if (!pendingApproval || pendingApproval.approvalStatus !== "pending") {
      return res.status(404).json({ message: "Pending approval not found" });
    }

    if (action === "approve") {
      // Update the approval status
      assignedObjective.pendingApprovals[approvalIndex].approvalStatus =
        "approved";
      assignedObjective.pendingApprovals[approvalIndex].approvedAt = new Date();
      assignedObjective.pendingApprovals[approvalIndex].approvedBy =
        req.user?.id;

      // Merge approved KPIs into the main objective's KPIs
      // This supports partial (single-KPI) approvals by merging instead of replacing
      if (pendingApproval.kpis && Array.isArray(pendingApproval.kpis)) {
        const approvedKpiIds = pendingApproval.kpis.map((k) => k.id);
        // Merge: replace matched KPIs, keep others unchanged
        assignedObjective.kpis = assignedObjective.kpis.map((kpi) => {
          const approvedKpi = pendingApproval.kpis.find(
            (ak) => ak.id === kpi.id
          );
          if (approvedKpi) {
            return approvedKpi;
          }
          return kpi;
        });
      }

      // After merging, check if ALL KPIs are now complete for status determination
      const allKpisNowComplete = assignedObjective.kpis.every((kpi) => {
        if (kpi.ratingType === "rating") {
          return kpi.currentRating && kpi.currentRating > 0;
        } else {
          return kpi.progress && kpi.progress >= 100;
        }
      });

      if (allKpisNowComplete) {
        assignedObjective.status = 2; // Completed
      } else {
        // Set status based on pending approval status, but don't exceed 1 unless criteria met
        assignedObjective.status = Math.min(pendingApproval.status || 0, 1);
      }

      // Add to progress history with the full merged KPI data
      const progressEntry = {
        updatedBy: req.user?.id,
        updatedAt: new Date(),
        kpis: assignedObjective.kpis, // Use merged KPI data
      };
      assignedObjective.progressHistory.push(progressEntry);

      await assignedObjective.save();

      res.status(200).json({
        message: "Progress update approved and applied successfully",
        assignedObjective: assignedObjective,
      });
    } else if (action === "reject") {
      // Update the approval status
      assignedObjective.pendingApprovals[approvalIndex].approvalStatus =
        "rejected";
      assignedObjective.pendingApprovals[approvalIndex].rejectionReason =
        rejectionReason || "Rejected by admin";

      await assignedObjective.save();

      res.status(200).json({
        message: "Progress update rejected successfully",
        assignedObjective: assignedObjective,
      });
    } else {
      res
        .status(400)
        .json({ message: "Invalid action. Use 'approve' or 'reject'" });
    }
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", error: e.message });
  }
};

const getKpiProgress = async (req, res) => {
  try {
    const { id } = req.params;

    const assignment = await AssignedObjective.findById(id)
      .populate("assignedTo", ["employeeName"])
      .populate("assignedBy", ["employeeName"])
      .populate("category", ["name"])
      .populate("templateId", ["name"]);

    if (!assignment) {
      return res.status(404).json({ message: "Assigned objective not found" });
    }

    // Extract KPI progress data
    const kpiProgress = assignment.kpis.map((kpi) => ({
      id: kpi.id,
      title: kpi.title,
      description: kpi.description,
      targetNumber: kpi.targetNumber,
      achievedNumber: kpi.achievedNumber,
      progress: kpi.progress || 0,
      measureUnit: kpi.measureUnit,
      isCustom: kpi.isCustom,
    }));

    res.status(200).json({
      message: "KPI progress fetched successfully",
      objectiveId: assignment._id,
      objectiveName: assignment.name,
      kpis: kpiProgress,
      overallProgress: assignment.calculatedProgress,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const updateKpiProgress = async (req, res) => {
  try {
    const { id } = req.params;
    const { kpiProgress, status } = req.body;

    if (!kpiProgress || !Array.isArray(kpiProgress)) {
      return res.status(400).json({ message: "KPI progress data is required" });
    }

    const currentAssignment = await AssignedObjective.findById(id)
      .populate("assignedTo", "employeeName reportingManager")
      .populate("templateId", "name");

    if (!currentAssignment) {
      return res.status(404).json({ message: "Assigned objective not found" });
    }

    // Validate KPI progress data
    for (const kpi of kpiProgress) {
      if (!kpi.id) {
        return res.status(400).json({ message: "Each KPI must have an ID" });
      }
      if (
        kpi.progress !== undefined &&
        (kpi.progress < 0 || kpi.progress > 100)
      ) {
        return res
          .status(400)
          .json({ message: "KPI progress must be between 0 and 100" });
      }
    }

    // Get the assigned employee's reporting manager
    const assignedEmployee = currentAssignment.assignedTo;
    let reportingManagerId = null;

    if (assignedEmployee && assignedEmployee.reportingManager) {
      reportingManagerId = assignedEmployee.reportingManager;
    }

    // Update KPIs with new progress data
    const updatedKpis = currentAssignment.kpis.map((kpi) => {
      const progressUpdate = kpiProgress.find((p) => p.id === kpi.id);
      if (progressUpdate) {
        // Handle different KPI types
        if (kpi.ratingType === "rating") {
          // For rating KPIs, only update rating fields, never set progress or achievedNumber
          const updatedKpi = {
            ...kpi.toObject(),
            currentRating:
              progressUpdate.currentRating !== undefined
                ? progressUpdate.currentRating
                : kpi.currentRating,
            targetRating: progressUpdate.targetRating || kpi.targetRating,
            allowDecimal:
              progressUpdate.allowDecimal !== undefined
                ? progressUpdate.allowDecimal
                : kpi.allowDecimal,
          };
          // Ensure no progress or achievedNumber for rating KPIs
          delete updatedKpi.progress;
          delete updatedKpi.achievedNumber;
          return updatedKpi;
        } else {
          // For numeric KPIs, handle progress and achievedNumber
          let calculatedAchievedNumber = kpi.achievedNumber || 0;

          // If KPI has a target number and is numeric, calculate achieved number
          if (
            kpi.targetNumber &&
            kpi.targetNumber > 0 &&
            progressUpdate.progress !== undefined
          ) {
            calculatedAchievedNumber = Math.round(
              (progressUpdate.progress / 100) * kpi.targetNumber
            );
          }

          // Use provided achieved number if it exists, otherwise use calculated one
          const finalAchievedNumber =
            progressUpdate.achievedNumber || calculatedAchievedNumber;

          const updatedKpi = {
            ...kpi.toObject(),
            progress: progressUpdate.progress,
            achievedNumber: finalAchievedNumber,
          };
          // Ensure no rating fields for numeric KPIs
          delete updatedKpi.currentRating;
          delete updatedKpi.targetRating;
          delete updatedKpi.allowDecimal;
          return updatedKpi;
        }
      }
      return kpi;
    });

    // Calculate overall progress (only from numeric KPIs)
    let calculatedProgress = 0;
    if (updatedKpis.length > 0) {
      // Only include numeric KPIs in progress calculation
      const numericKpis = updatedKpis.filter(
        (kpi) =>
          kpi.ratingType === "numeric" &&
          kpi.targetNumber &&
          kpi.targetNumber > 0
      );
      if (numericKpis.length > 0) {
        const totalWeight = numericKpis.reduce(
          (sum, kpi) => sum + kpi.targetNumber,
          0
        );
        const weightedProgress = numericKpis.reduce((sum, kpi) => {
          return sum + (kpi.progress || 0) * kpi.targetNumber;
        }, 0);
        calculatedProgress = Math.round(weightedProgress / totalWeight);
      } else {
        // If no numeric KPIs with targets, check if all rating KPIs have ratings
        const ratingKpis = updatedKpis.filter(
          (kpi) => kpi.ratingType === "rating"
        );
        if (
          ratingKpis.length > 0 &&
          ratingKpis.every((kpi) => kpi.currentRating > 0)
        ) {
          calculatedProgress = 100; // All rating KPIs have ratings, consider as complete
        } else {
          calculatedProgress = 0; // No progress to calculate
        }
      }
    }

    // For user submission, don't set status to completed - only admin approval can set status to 2
    // Set status based on progress level but cap at "In Progress" (1) for user submissions
    let finalStatus = status;
    if (finalStatus === undefined) {
      if (calculatedProgress === 0)
        finalStatus = 0; // Not Started
      else if (calculatedProgress >= 100)
        finalStatus = 1; // In Progress (cap at 1 for user submissions, even if 100% progress)
      else finalStatus = 1; // In Progress
    } else if (finalStatus === 2) {
      // Override user-submitted completed status to In Progress until admin approval
      finalStatus = 1;
    }

    // Create pending approval entry with only the submitted KPIs
    // Filter updatedKpis to only include the KPIs that were in the submitted kpiProgress
    const submittedKpiIds = kpiProgress.map((p) => p.id);
    const submittedKpis = updatedKpis.filter((kpi) =>
      submittedKpiIds.includes(kpi.id)
    );

    const pendingApproval = {
      status: finalStatus,
      requestedBy: req.user?.id || currentAssignment.assignedTo,
      kpis: submittedKpis,
      approvalTargets: {
        admins: true,
        reportingManager: reportingManagerId,
      },
    };

    const updatedAssignment = await AssignedObjective.findByIdAndUpdate(
      id,
      {
        $push: { pendingApprovals: pendingApproval },
        $set: {
          lastProgressUpdate: new Date(),
        },
      },
      { new: true }
    )
      .populate("assignedTo", ["employeeName", "reportingManager"])
      .populate("assignedBy", ["employeeName"])
      .populate("category", ["name"])
      .populate("templateId", ["name"])
      .populate("pendingApprovals.requestedBy", ["employeeName"]);

    res.status(200).json({
      message: "KPI progress update submitted for approval",
      assignment: updatedAssignment,
      approvalTargets: {
        sentToAdmins: true,
        sentToReportingManager: !!reportingManagerId,
      },
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const updatePendingApproval = async (req, res) => {
  try {
    const { id, approvalIndex } = req.params;
    const { kpiProgress, status } = req.body;

    const assignedObjective = await AssignedObjective.findById(id)
      .populate("assignedTo", "employeeName reportingManager")
      .populate("templateId", "name");

    if (!assignedObjective) {
      return res.status(404).json({ message: "Assigned objective not found" });
    }

    const pendingApproval = assignedObjective.pendingApprovals[approvalIndex];
    if (!pendingApproval || pendingApproval.approvalStatus !== "pending") {
      return res
        .status(404)
        .json({ message: "Pending approval not found or already processed" });
    }

    if (!kpiProgress || !Array.isArray(kpiProgress)) {
      return res.status(400).json({ message: "KPI progress data is required" });
    }

    const updatedKpis = assignedObjective.kpis.map((kpi) => {
      const progressUpdate = kpiProgress.find((p) => p.id === kpi.id);
      if (progressUpdate) {
        if (kpi.ratingType === "rating") {
          const updatedKpi = {
            ...kpi.toObject(),
            currentRating:
              progressUpdate.currentRating !== undefined
                ? progressUpdate.currentRating
                : kpi.currentRating,
            targetRating: progressUpdate.targetRating || kpi.targetRating,
            allowDecimal:
              progressUpdate.allowDecimal !== undefined
                ? progressUpdate.allowDecimal
                : kpi.allowDecimal,
          };
          delete updatedKpi.progress;
          delete updatedKpi.achievedNumber;
          return updatedKpi;
        } else {
          let calculatedAchievedNumber = kpi.achievedNumber || 0;

          if (
            kpi.targetNumber &&
            kpi.targetNumber > 0 &&
            progressUpdate.progress !== undefined
          ) {
            calculatedAchievedNumber = Math.round(
              (progressUpdate.progress / 100) * kpi.targetNumber
            );
          }

          const finalAchievedNumber =
            progressUpdate.achievedNumber || calculatedAchievedNumber;

          const updatedKpi = {
            ...kpi.toObject(),
            progress: progressUpdate.progress,
            achievedNumber: finalAchievedNumber,
          };
          delete updatedKpi.currentRating;
          delete updatedKpi.targetRating;
          delete updatedKpi.allowDecimal;
          return updatedKpi;
        }
      }
      return kpi;
    });

    let calculatedProgress = 0;
    if (updatedKpis.length > 0) {
      const numericKpis = updatedKpis.filter(
        (kpi) =>
          kpi.ratingType === "numeric" &&
          kpi.targetNumber &&
          kpi.targetNumber > 0
      );
      if (numericKpis.length > 0) {
        const totalWeight = numericKpis.reduce(
          (sum, kpi) => sum + kpi.targetNumber,
          0
        );
        const weightedProgress = numericKpis.reduce((sum, kpi) => {
          return sum + (kpi.progress || 0) * kpi.targetNumber;
        }, 0);
        calculatedProgress = Math.round(weightedProgress / totalWeight);
      } else {
        const ratingKpis = updatedKpis.filter(
          (kpi) => kpi.ratingType === "rating"
        );
        if (
          ratingKpis.length > 0 &&
          ratingKpis.every((kpi) => kpi.currentRating > 0)
        ) {
          calculatedProgress = 100;
        } else {
          calculatedProgress = 0;
        }
      }
    }

    // For user edits, don't set status to completed - only admin approval can set status to 2
    // Set status based on progress level but cap at "In Progress" (1) for user submissions
    let finalStatus = status;
    if (finalStatus === undefined) {
      if (calculatedProgress === 0) finalStatus = 0;
      else if (calculatedProgress >= 100)
        finalStatus = 1; // In Progress (cap at 1 for user edits)
      else finalStatus = 1;
    } else if (finalStatus === 2) {
      // Override user-submitted completed status to In Progress until admin approval
      finalStatus = 1;
    }

    // Filter to only include the submitted KPIs (don't overwrite entire KPI list)
    const submittedKpiIds = kpiProgress.map((p) => p.id);
    const submittedKpis = updatedKpis.filter((kpi) =>
      submittedKpiIds.includes(kpi.id)
    );

    assignedObjective.pendingApprovals[approvalIndex].kpis = submittedKpis;
    assignedObjective.pendingApprovals[approvalIndex].status = finalStatus;
    assignedObjective.pendingApprovals[approvalIndex].requestedAt = new Date();

    await assignedObjective.save();

    const populatedAssignment = await AssignedObjective.findById(id)
      .populate("assignedTo", ["employeeName", "reportingManager"])
      .populate("assignedBy", ["employeeName"])
      .populate("category", ["name"])
      .populate("templateId", ["name"])
      .populate("pendingApprovals.requestedBy", ["employeeName"]);

    res.status(200).json({
      message: "Pending approval updated successfully",
      assignment: populatedAssignment,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

module.exports = {
  assignObjective,
  getAssignedObjectives,
  getAssignedObjectiveById,
  updateAssignedObjective,
  deleteAssignedObjective,
  updateProgress,
  getPendingApprovals,
  approvePendingUpdate,
  getKpiProgress,
  updateKpiProgress,
  updatePendingApproval,
};
