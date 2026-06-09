const { default: mongoose } = require("mongoose");
const {
  AssignedObjective,
} = require("../../model/PerformanceManagement/AssignedObjective");
const { Employee } = require("../../model/Employee/Employee");
const { sendAssignedObjectiveEmail } = require("../../service/mailService");
const { convertToObjectId } = require("../../Utils");
const Logger = require("./../../../logger")("ObjectiveController.js");
const {
  PerformanceManagementSetting,
} = require("../../model/PerformanceManagement/Settings/PerformanceManagementSetting");
const {
  ObjectiveSetting,
} = require("../../model/PerformanceManagement/Settings/ObjectiveSetting");

// Helper function to validate category linking
const validateCategoryLinking = async (employeeId, categoryIds) => {
  const settings = await PerformanceManagementSetting.findOne({});

  if (
    !settings ||
    !settings.objectives ||
    !settings.objectives.categoryLinking
  ) {
    return { valid: true }; // No restrictions if settings not configured
  }

  const { selectionMode, maxCategories } = settings.objectives.categoryLinking;

  // Count existing objectives for this employee in current cycle
  const existingObjectives = await Objective.find({
    assignedTo: employeeId,
  }).populate("category");

  // Check if category already used (for Single mode)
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

  // Check max categories limit (for Multiple mode)
  if (selectionMode === "Multiple" && maxCategories) {
    const uniqueCategories = new Set(
      existingObjectives.flatMap((obj) =>
        obj.category ? obj.category.map((cat) => cat._id.toString()) : []
      )
    );

    // Calculate new unique categories after adding current ones
    const newUniqueCategories = new Set([...uniqueCategories]);
    categoryIds.forEach((categoryId) => {
      newUniqueCategories.add(categoryId.toString());
    });

    // If adding new categories would exceed the limit
    if (newUniqueCategories.size > maxCategories) {
      return {
        valid: false,
        message: `Maximum ${maxCategories} categories allowed per employee. Current: ${uniqueCategories.size}, Attempting: ${newUniqueCategories.size}`,
      };
    }
  }

  return { valid: true };
};

// const createObjective = async (req, res) => {
//   const {
//     name,
//     dueDate,
//     category,
//     priority,
//     description,
//     milestone,
//     employeeIds,
//     createdBy,
//   } = req.body;
//   try {
//     if (employeeIds != null) {
//       employeeIds.forEach(async (employeeId) => {
//         const objective = new Objective({
//           name: name,
//           dueDate: dueDate,
//           category: category,
//           priority: priority,
//           description: description,
//           milestone: milestone,
//           createdBy: createdBy,
//           assignedTo: employeeId,
//         });

//         objective.save((err, savedObjective) => {
//           if (err) {
//             res.status(400).json({ message: "Objective Failed To Save" });
//           } else {

//             const sendingEmail = async (savedObjective) => {
//               const {name: objectiveName, assignedTo} = savedObjective;
//               const employee = await Employee.findById(convertToObjectId(assignedTo));

//               const { employeeName, email } = employee;

//               const assignedObjectiveEmailModel = {
//                 name: employeeName,
//                 objectiveName,
//                 email,
//               };

//               await sendAssignedObjectiveEmail(assignedObjectiveEmailModel);
//             }

//             // Wait for all emails to be sent
//             await sendingEmail(savedObjective);

//             res
//               .status(200)
//               .json({ message: "Objective Saved Sucessfully", savedObjective });
//           }
//         });
//       });
//     }
//   } catch (e) {
//     res.status(400).json({ message: "Something Went Wrong" });
//   }
// };

const createObjective = async (req, res) => {
  try {
    const {
      name,
      dueDate,
      category,
      priority,
      description,
      employeeIds,
      createdBy,
      status,
      kpis,
    } = req.body;

    // Allow creating objectives without assignment (employeeIds can be empty, undefined, or null)
    if (
      employeeIds &&
      (!Array.isArray(employeeIds) || employeeIds.length === 0)
    ) {
      // If employeeIds is provided but empty, treat as unassigned objective
      employeeIds = null;
    }

    // Validate due date requirement: required when employees are assigned, optional when unassigned
    if (employeeIds && employeeIds.length > 0 && !dueDate) {
      return res.status(400).json({
        message:
          "Due date is required when objective is assigned to employee(s)",
      });
    }

    // Validate priority requirement: required when employees are assigned, optional when unassigned
    if (employeeIds && employeeIds.length > 0 && !priority) {
      return res.status(400).json({
        message:
          "Priority is required when objective is assigned to employee(s)",
      });
    }

    let objectives = [];

    if (employeeIds && employeeIds.length > 0) {
      // Validate category linking for each employee only if employees are assigned
      for (const employeeId of employeeIds) {
        const validation = await validateCategoryLinking(employeeId, category);
        if (!validation.valid) {
          return res.status(400).json({
            message: validation.message,
            error: "CATEGORY_LINKING_VIOLATION",
          });
        }
      }

      // Create objectives for each assigned employee
      objectives = employeeIds.map((employeeId) => ({
        name,
        dueDate: dueDate || null, // Handle optional due date
        category,
        priority,
        description: description || null,
        createdBy,
        assignedTo: employeeId,
        status: status || 0,
        kpis: kpis || [],
      }));
    } else {
      // Create unassigned objective - priority and due date are optional
      objectives = [
        {
          name,
          dueDate: dueDate || null,
          category,
          priority: priority || null, // Allow null priority for unassigned objectives
          description: description || null,
          createdBy,
          assignedTo: null, // No assignment
          status: status || 0,
          kpis: kpis || [],
        },
      ];
    }

    let savedObjective;

    if (employeeIds && employeeIds.length > 0) {
      // Create multiple objectives for assigned employees
      savedObjective = await Objective.insertMany(objectives);
    } else {
      // Create single objective for template
      savedObjective = await Objective.create(objectives[0]);
    }

    // Send emails only if objectives are assigned to employees
    if (employeeIds && employeeIds.length > 0) {
      const objectivesArray = Array.isArray(savedObjective)
        ? savedObjective
        : [savedObjective];
      await Promise.all(
        objectivesArray.map(async (obj) => {
          const { name: objectiveName, assignedTo } = obj;
          const employee = await Employee.findById(
            convertToObjectId(assignedTo)
          );

          if (!employee) {
            throw new Error("Employee not found");
          }

          // const { employeeName, email } = employee;

          // const assignedObjectiveEmailModel = {
          //   name: employeeName,
          //   objectiveName,
          //   email,
          // };

          // await sendAssignedObjectiveEmail(assignedObjectiveEmailModel);
        })
      );
    }

    res.status(200).json({
      message:
        employeeIds && employeeIds.length > 0
          ? "Objectives saved successfully"
          : "Objective template created successfully",
      savedObjective: Array.isArray(savedObjective)
        ? savedObjective
        : [savedObjective],
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

// New function to assign existing objectives to employees
const assignObjective = async (req, res) => {
  const { id } = req.params;
  const { employeeIds, priority, dueDate, kpis } = req.body;

  try {
    // Validate required fields
    if (
      !employeeIds ||
      !Array.isArray(employeeIds) ||
      employeeIds.length === 0
    ) {
      return res.status(400).json({
        message: "At least one employee must be selected for assignment",
      });
    }

    if (!priority) {
      return res.status(400).json({
        message: "Priority is required when assigning objectives",
      });
    }

    if (!dueDate) {
      return res.status(400).json({
        message: "Due date is required when assigning objectives",
      });
    }

    // Find the original objective
    const originalObjective = await Objective.findById(id)
      .populate("category", ["name"])
      .populate("createdBy", ["employeeName"]);

    if (!originalObjective) {
      return res.status(404).json({ message: "Objective not found" });
    }

    // Check if objective is already assigned
    if (originalObjective.assignedTo) {
      return res.status(400).json({
        message:
          "Objective is already assigned. Please use reassign functionality.",
      });
    }

    // Validate category linking for each employee
    if (originalObjective.category && originalObjective.category.length > 0) {
      const categoryIds = originalObjective.category.map((cat) =>
        cat._id.toString()
      );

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

    // Always create copies to preserve the original template
    // Create copies for all employees
    let assignedObjectives = [];
    const additionalObjectives = employeeIds.map((employeeId) => ({
      name: originalObjective.name,
      dueDate: dueDate,
      category: originalObjective.category,
      priority: priority,
      description: originalObjective.description,
      kpis: kpis || originalObjective.kpis || [], // Use customized KPIs if provided, otherwise use template KPIs
      createdBy: originalObjective.createdBy._id,
      assignedTo: employeeId,
      status: 0,
      progressHistory: [],
      pendingApprovals: [],
    }));

    const savedObjectives = await Objective.insertMany(additionalObjectives);
    assignedObjectives.push(...savedObjectives);

    // Send email notifications to all employees
    // await Promise.all(
    //   employeeIds.map(async (employeeId) => {
    //     const employee = await Employee.findById(employeeId);
    //     if (employee) {
    //       const assignedObjectiveEmailModel = {
    //         name: employee.employeeName,
    //         objectiveName: originalObjective.name,
    //         email: employee.email,
    //       };
    //       await sendAssignedObjectiveEmail(assignedObjectiveEmailModel);
    //     }
    //   })
    // );

    // Populate the response
    const populatedObjectives = await Objective.find({
      _id: { $in: assignedObjectives.map((obj) => obj._id) },
    })
      .populate("category", ["name"])
      .populate("assignedTo", ["employeeName"])
      .populate("createdBy", ["employeeName"]);

    res.status(200).json({
      message: "Objective(s) assigned successfully",
      objectives: populatedObjectives,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const updateObjective = async (req, res) => {
  const { id } = req.params;
  const currentUserRole = req.user?.role;
  const currentEmployeeId = req.user?.id;

  try {
    const existingObjective = await Objective.findById(id);
    if (!existingObjective) {
      return res.status(404).json({ message: "Objective not found" });
    }

    // Permission check
    if (currentUserRole !== "ADMIN" && currentUserRole !== "MANAGER") {
      // It's an employee
      const settings = await ObjectiveSetting.findOne({});
      const employeePermissions = settings?.permissions?.find(
        (p) => p.role.toLowerCase() === "employee"
      );

      if (!employeePermissions || !employeePermissions.canEdit) {
        return res
          .status(403)
          .json({ message: "You do not have permission to edit objectives" });
      }

      // Check if the objective belongs to the employee
      if (
        existingObjective.assignedTo?.toString() !==
        currentEmployeeId?.toString()
      ) {
        return res
          .status(403)
          .json({ message: "You can only edit your own objectives" });
      }

      // For employees, restrict which fields can be updated
      const allowedFields = ["name", "description", "kpis"];
      const updateData = { ...req.body };

      // Remove restricted fields that employees cannot edit
      const restrictedFields = [
        "category",
        "priority",
        "dueDate",
        "assignedTo",
        "createdBy",
        "status",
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

    // If category is being updated, validate the change
    if (req.body.category) {
      // Convert to arrays for comparison
      const existingCategories = Array.isArray(existingObjective.category)
        ? existingObjective.category.map((cat) => cat.toString())
        : [existingObjective.category.toString()];
      const newCategories = Array.isArray(req.body.category)
        ? req.body.category.map((cat) => cat.toString())
        : [req.body.category.toString()];

      // Only validate if categories are actually changing
      const categoriesChanged =
        JSON.stringify(existingCategories.sort()) !==
        JSON.stringify(newCategories.sort());

      if (categoriesChanged) {
        const validation = await validateCategoryLinking(
          existingObjective.assignedTo,
          req.body.category
        );
        if (!validation.valid) {
          return res.status(400).json({
            message: validation.message,
            error: "CATEGORY_LINKING_VIOLATION",
          });
        }
      }
    }

    // Handle the update - ensure we don't override required fields with invalid data
    const updateData = { ...req.body };

    // Remove employeeIds if present (not used in updates)
    if (updateData.employeeIds) {
      delete updateData.employeeIds;
    }

    // Validate due date requirement when assigning to employee
    if (updateData.assignedTo) {
      let hasDueDate = updateData.dueDate;

      // If no due date in update, check existing objective
      if (!hasDueDate) {
        const existingObjective = await Objective.findById(id);
        hasDueDate = existingObjective.dueDate;
      }

      if (!hasDueDate) {
        return res.status(400).json({
          message: "Due date is required when objective is assigned to employee(s)",
        });
      }
    }

    // Ensure description is not empty
    if (!updateData.description || updateData.description.trim() === "") {
      updateData.description = null;
    }

    // Ensure arrays are properly initialized
    if (!updateData.kpis) {
      updateData.kpis = [];
    }

    const objective = await Objective.findByIdAndUpdate(id, updateData, {
      new: true,
    })
      .populate("category", ["name"])
      .populate("assignedTo", ["employeeName"])
      .populate("createdBy", ["employeeName"]);

    if (!objective) {
      return res.status(404).json({ message: "Objective not found" });
    }

    res
      .status(200)
      .json({ message: "Objective Updated Successfully", objective });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", error: e.message });
  }
};

const getObjectiveById = async (req, res) => {
  const { id } = req.params;
  try {
    const objective = await Objective.findById(id)
      .populate("assignedTo", "employeeName") // Populate the 'assignedTo' field with 'employeeName'
      .populate("createdBy", "employeeName") // Populate the 'createdBy' field with 'employeeName'
      .exec();

    if (!objective) {
      return res.status(404).json({ message: "Objective Not Found" });
    }

    // Extract employeeName for 'assignedTo' and 'createdBy' fields
    const populatedObjective = objective.toObject();
    populatedObjective.assignedTo =
      populatedObjective.assignedTo?.employeeName || null;
    populatedObjective.createdBy = populatedObjective.createdBy.employeeName;

    res.status(200).json({
      message: "Objective Fetched Successful",
      objective: populatedObjective,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", error: e.message });
  }
};

const deleteObjective = async (req, res) => {
  const { id } = req.params;
  try {
    await Objective.findByIdAndDelete(id);
    res.status(200).json({ message: "Objective Deleted Successfully" });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getProgressHistory = async (req, res) => {
  const { id } = req.params;
  try {
    const objective = await Objective.findById(id)
      .select("progressHistory")
      .populate("progressHistory.updatedBy", ["employeeName"])
      .sort({ "progressHistory.updatedAt": -1 });

    if (!objective) {
      return res.status(404).json({ message: "Objective not found" });
    }

    res.status(200).json({
      message: "Progress history fetched successfully",
      progressHistory: objective.progressHistory || [],
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", error: e.message });
  }
};

const reassignObjective = async (req, res) => {
  const { objectiveId, newEmployeeId } = req.body;

  try {
    // Find the original objective
    const originalObjective = await Objective.findById(objectiveId)
      .populate("category", ["name"])
      .populate("createdBy", ["employeeName"]);

    if (!originalObjective) {
      return res.status(404).json({ message: "Objective not found" });
    }

    // Find the new employee
    const newEmployee = await Employee.findById(newEmployeeId);
    if (!newEmployee) {
      return res.status(404).json({ message: "New employee not found" });
    }

    // Validate category linking for the new employee
    if (originalObjective.category && originalObjective.category.length > 0) {
      const categoryIds = originalObjective.category.map((cat) =>
        cat._id.toString()
      );
      const validation = await validateCategoryLinking(
        newEmployeeId,
        categoryIds
      );
      if (!validation.valid) {
        return res.status(400).json({
          message: validation.message,
          error: "CATEGORY_LINKING_VIOLATION",
        });
      }
    }

    // Create a new objective with the same data but assigned to the new employee
    const newObjective = new Objective({
      name: originalObjective.name,
      dueDate: originalObjective.dueDate,
      category: originalObjective.category,
      priority: originalObjective.priority,
      description: originalObjective.description,
      kpis: originalObjective.kpis || [],
      createdBy: originalObjective.createdBy._id,
      assignedTo: newEmployeeId,
      status: 0, // Reset to "Not Started" for the new assignment
      progressHistory: [], // Reset progress history for the new assignment
      pendingApprovals: [], // Reset pending approvals for the new assignment
    });

    const savedObjective = await newObjective.save();

    // Send email notification to the new employee
    // const assignedObjectiveEmailModel = {
    //   name: newEmployee.employeeName,
    //   objectiveName: originalObjective.name,
    //   email: newEmployee.email,
    // };

    // await sendAssignedObjectiveEmail(assignedObjectiveEmailModel);

    // Populate the response with related data
    const populatedObjective = await Objective.findById(savedObjective._id)
      .populate("category", ["name"])
      .populate("assignedTo", ["employeeName"])
      .populate("createdBy", ["employeeName"]);

    res.status(200).json({
      message: "Objective reassigned successfully",
      objective: populatedObjective,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const getAllObjective = async (req, res) => {
  try {
    const {
      page = 1,
      limit = 10,
      search,
      category,
      status,
      assignedTo,
      cycle,
    } = req.query;
    const skip = (page - 1) * limit;

    // Build query
    let query = {};

    // Filter by search term
    if (search) {
      query.$or = [
        { name: { $regex: search, $options: "i" } },
        { description: { $regex: search, $options: "i" } },
      ];
    }

    // Filter by category
    if (category) {
      query.category = category;
    }

    // Filter by status
    if (status !== undefined) {
      query.status = parseInt(status);
    }

    // Filter by assignment
    if (assignedTo === "unassigned") {
      query.assignedTo = null;
    } else if (assignedTo) {
      query.assignedTo = assignedTo;
    }

    // Filter by cycle if provided
    if (cycle) {
      const ReviewCycle =
        require("../../model/PerformanceManagement/ReviewCycle").ReviewCycle;
      const [cycleId, cycleOrder] = cycle.split("_");

      if (cycleId && cycleOrder) {
        const reviewCycle = await ReviewCycle.findById(cycleId);
        if (reviewCycle) {
          const targetCycle = reviewCycle.cycles.find(
            (cycle) => cycle.order === parseInt(cycleOrder)
          );

          if (targetCycle) {
            query.createdAt = {
              $gte: new Date(targetCycle.startDate),
              $lte: new Date(targetCycle.endDate),
            };
          }
        }
      }
    }

    const objectives = await Objective.find(query)
      .populate("category", ["name"])
      .populate("assignedTo", ["employeeName"])
      .populate("createdBy", ["employeeName"])
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Objective.countDocuments(query);

    res.status(200).json({
      objectives,
      pagination: {
        current: parseInt(page),
        pageSize: parseInt(limit),
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const getObjectiveByUser = async (req, res) => {
  try {
    const { userId } = req.query;
    const { page = 1, limit = 10, status } = req.query;
    const skip = (page - 1) * limit;

    if (!userId) {
      return res.status(400).json({ message: "User ID is required" });
    }

    let query = { assignedTo: userId };

    // Filter by status if provided
    if (status !== undefined) {
      query.status = parseInt(status);
    }

    const objectives = await Objective.find(query)
      .populate("category", ["name"])
      .populate("createdBy", ["employeeName"])
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(parseInt(limit));

    const total = await Objective.countDocuments(query);

    res.status(200).json({
      objectives,
      pagination: {
        current: parseInt(page),
        pageSize: parseInt(limit),
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

module.exports = {
  createObjective,
  getAllObjective,
  getObjectiveById,
  updateObjective,
  deleteObjective,
  getObjectiveByUser,
  getProgressHistory,
  reassignObjective,
  assignObjective,
};
