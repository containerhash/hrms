const DesignationModel = require("../../model/Designation/Designation");
const { Employee } = require("../../model/Employee/Employee");
const Logger = require("./../../../logger")("DesignationController.js");
const { conflictResponse } = require("./../../Utils/response/reponse.utils");
const { validateDesignationLevel } = require("../../Utils/designationValidation");

const {
  EmployeeHistoryModel,
} = require("../../model/Employee/EmployeeHistory");
const { changeToNepaliDate } = require("../../Utils/dateUtils");
const createdesignation = async (req, res) => {
  try {
    const { title, type, maxLevels } = req.body;

    const designationFilter = {};
    if (title) {
      designationFilter.title = {
        $regex: new RegExp(title, "i"),
      };
    }

    const checkdesignation = await DesignationModel.findOne(designationFilter);

    if (checkdesignation) {
      return conflictResponse(
        res,
        "A designation with the same name already exists"
      );
    }

    // Create levels array for multi-level designations
    let levels = [];
    if (type === "multi" && maxLevels) {
      for (let i = 1; i <= maxLevels; i++) {
        levels.push({
          level: i,
          title: `${title} ${i}`,
          isAssigned: false,
        });
      }
    }

    const designation = new DesignationModel({
      ...req.body,
      levels,
    });

    await designation.save();
    res
      .status(201)
      .json({ success: true, message: "designation Created", designation });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ success: true, message: e });
  }
};

const getAlldesignation = async (req, res) => {
  try {
    const alldesignation = await DesignationModel.find({});

    // Format designations to include level information
    const formattedDesignations = [];

    for (const designation of alldesignation) {
      if (designation.type === "single") {
        // Single-level designations - no level info needed
        formattedDesignations.push({
          _id: designation._id,
          title: designation.title,
          type: designation.type,
          description: designation.description,
          maxLevels: designation.maxLevels,
          levels: designation.levels,
          isAssigned: designation.isAssigned,
        });
      } else if (designation.type === "multi") {
        // Multi-level designations - show base designation with level information
        const assignedLevels = designation.levels.filter(
          (level) => level.isAssigned
        );
        if (assignedLevels.length > 0) {
          formattedDesignations.push({
            _id: designation._id,
            title: designation.title,
            type: designation.type,
            description: designation.description,
            maxLevels: designation.maxLevels,
            levels: designation.levels,
            isAssigned: designation.isAssigned,
            hasAssignedLevels: true,
            assignedLevelsCount: assignedLevels.length,
          });
        } else {
          // If no levels assigned, add the base designation
          formattedDesignations.push({
            _id: designation._id,
            title: designation.title,
            type: designation.type,
            description: designation.description,
            maxLevels: designation.maxLevels,
            levels: designation.levels,
            isAssigned: designation.isAssigned,
            hasAssignedLevels: false,
          });
        }
      }
    }

    res
      .status(200)
      .json({
        message: "designation Fetched Successful",
        alldesignation: formattedDesignations,
      });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getdesignationById = async (req, res) => {
  const { id } = req.params;
  try {
    const designation = await DesignationModel.findById(id);
    res
      .status(200)
      .json({ message: "designation Fetched Successful", designation });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const deletedesignation = async (req, res) => {
  const { id } = req.params;
  try {
    const designation = await DesignationModel.findById(id);
    if (!designation) {
      return res.status(404).json({
        message: "Designation not found",
      });
    }

    // Check if the employee is associated with a designation
    const employeeDesignation = await Employee.find({ designation: id });
    if (employeeDesignation.length > 0) {
      return res.status(400).json({
        message: "Cannot Delete Designation associated with a Employee",
      });
    }

    // For multi-level designations, check if any levels are assigned
    if (designation.type === "multi") {
      const assignedLevels = designation.levels.filter(
        (level) => level.isAssigned
      );
      if (assignedLevels.length > 0) {
        return res.status(400).json({
          message: `Cannot Delete Designation. Levels ${assignedLevels.map((l) => l.level).join(", ")} are assigned to employees`,
        });
      }
    }

    await DesignationModel.findByIdAndDelete(id);
    res
      .status(200)
      .json({ message: "designation Deleted Successfully", designation });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const updatedesignation = async (req, res) => {
  const { id } = req.params;
  const { type, maxLevels, title, description } = req.body;

  try {
    const existingDesignation = await DesignationModel.findById(id);

    if (!existingDesignation) {
      return res.status(404).json({
        success: false,
        message: "Designation not found",
      });
    }

    // Create update object with all provided fields
    const updateData = {
      title: title || existingDesignation.title,
      description: description || existingDesignation.description,
      type: type || existingDesignation.type,
      maxLevels: maxLevels || existingDesignation.maxLevels,
    };

    // Handle type change from single to multi or vice versa
    if (type && type !== existingDesignation.type) {
      if (type === "multi") {
        // Converting from single to multi
        if (!maxLevels) {
          return res.status(400).json({
            success: false,
            message: "maxLevels is required when type is multi",
          });
        }

        // Create levels array
        const levels = [];
        for (let i = 1; i <= maxLevels; i++) {
          levels.push({
            level: i,
            title: `${title || existingDesignation.title} ${i}`,
            isAssigned: false,
          });
        }
        updateData.levels = levels;
      } else {
        // Converting from multi to single
        // Check if any levels are assigned
        const assignedLevels = existingDesignation.levels.filter(
          (level) => level.isAssigned
        );
        if (assignedLevels.length > 0) {
          return res.status(400).json({
            success: false,
            message: `Cannot change to single level. Levels ${assignedLevels.map((l) => l.level).join(", ")} are assigned to employees`,
          });
        }
        updateData.levels = [];
        updateData.maxLevels = 1;
        // Ensure title is updated when converting to single
        updateData.title = title || existingDesignation.title;
      }
    }

    // Handle maxLevels change for multi-level designations
    if (
      type === "multi" &&
      maxLevels &&
      maxLevels !== existingDesignation.maxLevels
    ) {
      if (maxLevels < existingDesignation.maxLevels) {
        // Check if higher levels are assigned
        const assignedHigherLevels = existingDesignation.levels.filter(
          (level) => level.isAssigned && level.level > maxLevels
        );
        if (assignedHigherLevels.length > 0) {
          return res.status(400).json({
            success: false,
            message: `Cannot reduce levels. Levels ${assignedHigherLevels.map((l) => l.level).join(", ")} are assigned to employees`,
          });
        }
      }

      // Update levels array
      const levels = [];
      for (let i = 1; i <= maxLevels; i++) {
        const existingLevel = existingDesignation.levels.find(
          (l) => l.level === i
        );
        levels.push({
          level: i,
          title: existingLevel
            ? existingLevel.title
            : `${title || existingDesignation.title} ${i}`,
          isAssigned: existingLevel ? existingLevel.isAssigned : false,
        });
      }
      updateData.levels = levels;
    }

    const designation = await DesignationModel.findByIdAndUpdate(
      id,
      updateData,
      {
        new: true,
      }
    );
    res.status(200).json({
      success: true,
      message: "designation Updated Successfully",
      designation,
    });
  } catch (e) {
    Logger.printError(e, req);
    res
      .status(400)
      .json({ success: false, message: "Something Went Wrong", e });
  }
};

const assignDesignation = async (req, res) => {
  try {
    const { employeeName, designation, designationLevel, effectiveDate } =
      req.body;

    // Validate required fields
    if (!employeeName || !designation || !effectiveDate) {
      return res.status(400).json({
        success: false,
        message:
          "employeeNames (array), designation, and effectiveDate are required",
      });
    }

    // Check if designation exists
    const checkDesignation = await DesignationModel.findById(designation);
    if (!checkDesignation) {
      return res.status(404).json({
        success: false,
        message: "Designation does not exist",
      });
    }

    // Validate designation level before processing (using pre-fetched designation for performance)
    const levelValidation = await validateDesignationLevel(designation, designationLevel, checkDesignation);
    if (!levelValidation.isValid) {
      return res.status(400).json({
        success: false,
        message: levelValidation.error,
      });
    }

    // Convert single employee to array for consistent processing
    const employeeIds = Array.isArray(employeeName)
      ? employeeName
      : [employeeName];

    const results = [];
    const currentDate = new Date();
    const nepaliEffectiveDate = changeToNepaliDate(effectiveDate);

    // Process each employee
    for (const employeeId of employeeIds) {
      try {
        const employee = await Employee.findById(employeeId).populate(
          "designation",
          ["title"]
        );

        if (!employee) {
          results.push({
            employeeId,
            status: "error",
            message: "Employee not found",
          });
          continue;
        }

        // Skip if already has the same designation and level
        const sameDesignation =
          employee.designation?._id?.toString() === designation;
        const sameLevel =
          checkDesignation.type === "single" ||
          employee.designationLevel === designationLevel;

        if (sameDesignation && sameLevel) {
          results.push({
            employeeId: employee._id,
            status: "skipped",
            message: "Employee already has this designation and level",
          });
          continue;
        }

        // Update old designation level assignment
        if (employee.designation && employee.designationLevel) {
          const oldDesignationDoc = await DesignationModel.findById(
            employee.designation
          );
          if (oldDesignationDoc && oldDesignationDoc.type === "multi") {
            // Check if this is the last employee with this level
            const employeesWithSameLevel = await Employee.countDocuments({
              designation: employee.designation,
              designationLevel: employee.designationLevel,
              _id: { $ne: employee._id } // Exclude current employee
            });

            // Only unmark if no other employees have this level
            if (employeesWithSameLevel === 0) {
              await DesignationModel.updateOne(
                {
                  _id: employee.designation,
                  "levels.level": employee.designationLevel,
                },
                { $set: { "levels.$.isAssigned": false } }
              );
            }
          }
        } else if (employee.designation) {
          // Handle single-level designation unassignment
          const oldDesignationDoc = await DesignationModel.findById(
            employee.designation
          );
          if (oldDesignationDoc && oldDesignationDoc.type === "single") {
            // Check if this is the last employee with this designation
            const employeesWithSameDesignation = await Employee.countDocuments({
              designation: employee.designation,
              _id: { $ne: employee._id } // Exclude current employee
            });

            // Only unmark if no other employees have this designation
            if (employeesWithSameDesignation === 0) {
              await DesignationModel.updateOne(
                { _id: employee.designation },
                { $set: { isAssigned: false } }
              );
            }
          }
        }

        // Store old designation for history
        const oldDesignation = employee.designation;
        const oldLevel = employee.designationLevel;

        // Update employee's designation and level
        employee.designation = designation;
        employee.designationLevel =
          checkDesignation.type === "multi" ? designationLevel : null;
        employee.updatedAt = currentDate;
        await employee.save();

        // Update designation level assignment
        if (checkDesignation.type === "multi") {
          await DesignationModel.updateOne(
            { _id: designation, "levels.level": designationLevel },
            { $set: { "levels.$.isAssigned": true } }
          );
        } else {
          // For single-level designations, mark as assigned
          await DesignationModel.updateOne(
            { _id: designation },
            { $set: { isAssigned: true } }
          );
        }

        // Create history record
        let remarks = `Designation changed from ${oldDesignation?.title || "N/A"}`;
        if (
          oldDesignation?.title === checkDesignation.title &&
          oldLevel !== designationLevel
        ) {
          remarks += ` level ${oldLevel} to level ${designationLevel}`;
        } else if (checkDesignation.type === "multi") {
          remarks += ` to ${checkDesignation.title} level ${designationLevel}`;
        } else {
          remarks += ` to ${checkDesignation.title}`;
        }

        await EmployeeHistoryModel.create({
          employee: employee._id,
          event: "DESIGNATION_CHANGED",
          eventType: "DESIGNATION_CHANGED",
          actionBy: req.user?._id,
          actionByName: req.user?.employeeName || "System",
          project: employee.project,
          designation: designation,
          remarks,
          employeeStatus: employee.status,
          effectiveDate: nepaliEffectiveDate,
          createdBy: req.user?._id,
          updatedBy: req.user?._id,
        });

        results.push({
          employeeId: employee._id,
          status: "success",
          message: "Designation updated successfully",
        });
      } catch (error) {
        results.push({
          employeeId: employeeId,
          status: "error",
          message: error.message,
        });
      }
    }

    // Check if any operations were successful
    const hasSuccess = results.some((r) => r.status === "success");

    if (!hasSuccess) {
      return res.status(400).json({
        success: false,
        message: "Failed to update designation for any employee",
        results,
      });
    }

    res.status(200).json({
      success: true,
      message: "Designation update completed",
      results,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

const getDesignationsWithLevels = async (req, res) => {
  try {
    const designations = await DesignationModel.find({});

    const formattedDesignations = [];

    for (const designation of designations) {
      if (designation.type === "single") {
        formattedDesignations.push({
          _id: designation._id,
          title: designation.title,
          type: designation.type,
          description: designation.description,
        });
      } else if (designation.type === "multi") {
        // Add only assigned levels for multi-level designations
        const assignedLevels = designation.levels.filter(
          (level) => level.isAssigned
        );
        for (const level of assignedLevels) {
          formattedDesignations.push({
            _id: designation._id,
            title: level.title,
            type: designation.type,
            level: level.level,
            baseTitle: designation.title,
            description: designation.description,
          });
        }
      }
    }

    res.status(200).json({
      message: "Designations with levels fetched successfully",
      designations: formattedDesignations,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getBaseDesignations = async (req, res) => {
  try {
    const designations = await DesignationModel.find({});

    // Return only base designation information (no individual levels)
    const baseDesignations = designations.map((designation) => ({
      _id: designation._id,
      title: designation.title,
      type: designation.type,
      description: designation.description,
      maxLevels: designation.maxLevels,
      levels: designation.levels,
    }));

    res.status(200).json({
      message: "Base designations fetched successfully",
      designations: baseDesignations,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

// New API: Get designations that are assigned to employees
const getDesignationsAssignedToEmployees = async (req, res) => {
  try {
    // Get all designations from the database
    const allDesignations = await DesignationModel.find({});

    const result = [];

    for (const designation of allDesignations) {
      if (designation.type === "single") {
        // For single-level designations, only return if assigned to employees
        if (designation.isAssigned) {
          result.push({
            _id: designation._id,
            title: designation.title,
            type: designation.type,
            description: designation.description,
          });
        }
      } else if (designation.type === "multi") {
        // For multi-level designations, only return levels that are assigned to employees
        const assignedLevels = designation.levels.filter(level => level.isAssigned);

        for (const level of assignedLevels) {
          result.push({
            _id: `${designation._id}_${level.level}`, // Create unique ID for each level
            title: level.title,
            type: designation.type,
            level: level.level,
            baseTitle: designation.title,
            baseDesignationId: designation._id, // Keep reference to base designation
            description: designation.description,
          });
        }
      }
    }

    // Sort by title for consistent ordering
    result.sort((a, b) => {
      const titleA = a.baseTitle || a.title;
      const titleB = b.baseTitle || b.title;
      return titleA.localeCompare(titleB);
    });


    res.status(200).json({
      message: "Designations fetched successfully",
      designations: result,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

module.exports = {
  createdesignation,
  getAlldesignation,
  getBaseDesignations,
  getdesignationById,
  updatedesignation,
  deletedesignation,
  assignDesignation,
  getDesignationsWithLevels,
  getDesignationsAssignedToEmployees,
};
