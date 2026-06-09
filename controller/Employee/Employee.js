const { default: mongoose } = require("mongoose");
const { Employee, UpdatedEmployee } = require("../../model/Employee/Employee");
const {
  EmployeeHistoryModel,
  eventEnums,
} = require("../../model/Employee/EmployeeHistory");
const userModel = require("../../model/Users/userModals");
const Logger = require("../../../logger")("Employee.js");
const { cleanupEmployeeAssociations } = require("../../Utils/Offboarding");
const { hashedPassword } = require("../../Utils/authServices");
const { changeToNepaliDate } = require("../../Utils/dateUtils");
const { sendEmail } = require("../../Utils/notify");
const {
  validateDesignationLevel,
  validateAndCleanDesignationLevel,
} = require("../../Utils/designationValidation");

const assignShiftModel = require("../../model/Shift/assignShift");
const shiftModel = require("../../model/Shift/shifts");
const {
  handleEmployeeResignation,
} = require("../../services/employeeResignationService");
const { log } = require("handlebars");

const getEmployeesByShift = async (req, res) => {
  try {
    const { shiftId } = req.query;

    if (!shiftId) {
      return res.status(400).json({
        success: false,
        message: "Shift ID is required",
      });
    }

    // Find the shift with assigned employees
    const shift = await shiftModel.findById(shiftId).select("assignedTo");

    if (!shift || !shift.assignedTo || shift.assignedTo.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No employees found for the given shift",
      });
    }

    // Get employee numbers from the shift
    const employeeNumbers = shift.assignedTo.map((emp) => emp.userSn);

    // Fetch actual employee data from the Employee collection
    const employees = await Employee.find({
      employeeNumber: { $in: employeeNumbers },
    }).select("employeeNumber employeeName _id");

    res.status(200).json({
      success: true,
      data: employees,
    });
  } catch (error) {
    console.error("Error getting employees by shift:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error.message,
    });
  }
};

const getEmployee = async (req, res) => {
  let filter = {};
  if ("status" in req.query) {
    const status = req.query.status.split(",");
    filter = { ...filter, status: { $in: status } };
  }
  try {
    const employee = await Employee.find(filter)
      .populate("designation", ["title"])
      .populate("department", ["departmentName"])
      .populate("project", ["name"])
      .populate("reportingManager", ["employeeName"])
      .sort({ employeeName: 1 });
    res.status(200).json({ employee, success: true });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: "internal Server Error" });
  }
};

const checkEmail = async (req, res) => {
  const { email } = req.params;
  const existingEmployeeEmail = await Employee.findOne({ email });
  if (existingEmployeeEmail) {
    return res.status(200).json({
      success: false,
      message: `Employee with this email ${email} already exists`,
    });
  } else {
    return res.status(200).json({
      success: true,
      message: `Employee with this email ${email} does not exist`,
    });
  }
};

const addEmployee = async (req, res) => {
  try {
    const {
      employeeNumber,
      employeeName,
      gender,
      email,
      status,
      dob,
      mobileNumber,
      confirmationDate,
      // emergency,
    } = req.body;

    const currentUser = req.user; // Assuming user is set by auth middleware

    // Validate required fields
    const requiredFields = {
      employeeNumber,
      employeeName,
      gender,
      email,
      status,
      dob,
      mobileNumber,
      confirmationDate,
    };

    const missingFields = Object.entries(requiredFields)
      .filter(([_, value]) => !value)
      .map(([key]) => key);

    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Missing required fields: ${missingFields.join(", ")}`,
      });
    }

    // Check for existing employee
    const existingEmployee = await Employee.findOne({
      $or: [{ employeeNumber }, { email }],
    });

    if (existingEmployee) {
      const conflictField =
        existingEmployee.employeeNumber === employeeNumber
          ? "employeeNumber"
          : "email";
      return res.status(409).json({
        success: false,
        message: `Employee with this ${conflictField} already exists`,
      });
    }

    // Validate designation level
    if (req.body.designation) {
      const DesignationModel = require("../../model/Designation/Designation");
      const desDoc = await DesignationModel.findById(req.body.designation);
      if (!desDoc) {
        return res.status(400).json({
          success: false,
          message: "Designation not found",
        });
      }

      const levelValidation = await validateAndCleanDesignationLevel(
        req.body.designation,
        req.body.designationLevel,
        desDoc
      );
      if (!levelValidation.isValid) {
        return res.status(400).json({
          success: false,
          message: levelValidation.error,
        });
      }
      // Use cleaned level
      req.body.designationLevel = levelValidation.cleanedLevel;
    }

    // Create employee with tracking info
    const onboardingStatus = status === "working" ? "onboarded" : "pending";
    const employee = await Employee.create({
      ...req.body,
      onboardingStatus,
      _createdBy: currentUser?._id,
      _createdByName: currentUser?.employeeName || "System",
      _ipAddress: req.ip || req.connection.remoteAddress || "0.0.0.0",
    });

    // Update designation assignment status
    if (employee.designation) {
      const DesignationModel = require("../../model/Designation/Designation");
      const designationDoc = await DesignationModel.findById(
        employee.designation
      );
      if (designationDoc) {
        if (designationDoc.type === "multi" && employee.designationLevel) {
          await DesignationModel.updateOne(
            {
              _id: employee.designation,
              "levels.level": employee.designationLevel,
            },
            { $set: { "levels.$.isAssigned": true } }
          );
        } else if (designationDoc.type === "single") {
          await DesignationModel.updateOne(
            { _id: employee.designation },
            { $set: { isAssigned: true } }
          );
        }
      }
    }

    // Log employee creation
    await Employee.logEvent(employee._id, {
      event: "created",
      eventType: "EMPLOYEE_CREATED",
      actionBy: currentUser?._id,
      actionByName: currentUser?.employeeName || "System",
      note: "New employee record created",
      employeeStatus: status,
      effectiveDate: new Date(),
      changedFields: Object.keys(req.body).reduce(
        (acc, key) => ({
          ...acc,
          [key]: { newValue: req.body[key] },
        }),
        {}
      ),
    });

    // Create user account if status is working
    if (employee.status === "working") {
      try {
        const password = "1234";
        const user = await userModel.create({
          email: employee.email,
          password: await hashedPassword(password),
          userName: employee.email,
          role: "USER",
        });

        // Log account creation (without email tracking)
        await Employee.logEvent(employee._id, {
          event: eventEnums.ACCOUNT_CREATED,
          actionBy: currentUser?._id,
          actionByName: currentUser?.employeeName || "System",
          note: "User account created",
          employeeStatus: employee.status,
          effectiveDate: new Date(),
        });
      } catch (error) {
        Logger.printError("Error creating user account:", error);
      }
    }

    Logger.printInfo("Employee Added Successfully");
    res.status(201).json({
      employee,
      success: true,
      message: "Employee Created Successfully",
    });
  } catch (error) {
    console.log(error);
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "internal Server Error", error });
  }
};

const updateEmployee = async (req, res) => {
  const { id } = req.params;
  // const ipAddress = getClientIp(req);
  const currentUser = req.user;

  try {
    const checkEmployee = await Employee.findById(id)
      .populate("designation", ["title"])
      .populate("department", ["departmentName"])
      .populate("project", ["name"])
      .populate("reportingManager", ["employeeName"]);

    if (!checkEmployee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    // Validate designation level if designation or level is being updated
    if (
      req.body.designation !== undefined ||
      req.body.designationLevel !== undefined
    ) {
      const DesignationModel = require("../../model/Designation/Designation");
      const targetDesignationId =
        req.body.designation || checkEmployee.designation;
      const targetLevel =
        req.body.designationLevel !== undefined
          ? req.body.designationLevel
          : checkEmployee.designationLevel;

      if (!targetDesignationId) {
        if (targetLevel !== null && targetLevel !== undefined) {
          return res.status(400).json({
            success: false,
            message: "Cannot set designation level without a designation",
          });
        }
      } else {
        const desId = targetDesignationId._id || targetDesignationId;
        const desDoc = await DesignationModel.findById(desId);

        if (!desDoc) {
          return res.status(400).json({
            success: false,
            message: "Designation not found",
          });
        }

        const levelValidation = await validateAndCleanDesignationLevel(
          desId,
          targetLevel,
          desDoc
        );
        if (!levelValidation.isValid) {
          return res.status(400).json({
            success: false,
            message: levelValidation.error,
          });
        }

        // Use the cleaned level (e.g., automatically sets to null for single-level designations)
        req.body.designationLevel = levelValidation.cleanedLevel;
      }
    }

    // Track changes for specific fields
    const changes = [];
    const trackedFields = [
      "email",
      "employeeName",
      "designation",
      "department",
      "project",
      "reportingManager",
      "status",
      "dateOfJoining",
      "dateOfResignation",
      "mobileNumber",
      "personalEmail",
    ];

    // Check for changes in tracked fields
    for (const field of trackedFields) {
      if (
        req.body[field] !== undefined &&
        JSON.stringify(req.body[field]) !== JSON.stringify(checkEmployee[field])
      ) {
        changes.push({
          field,
          oldValue: checkEmployee[field],
          newValue: req.body[field],
        });
      }
    }

    // Add tracking info to update
    const updateData = {
      ...req.body,
      _updatedBy: currentUser?._id,
      _updatedByName: currentUser?.employeeName || "System",
      // _ipAddress: ipAddress,
    };

    // Perform the update
    const updatedEmployee = await Employee.findByIdAndUpdate(id, updateData, {
      new: true,
      runValidators: true,
    })
      .populate({
        path: "department",
        select: "departmentName",
        model: "Department",
      })
      .populate({
        path: "project",
        select: "name",
        model: "Project",
      })
      .populate({
        path: "reportingManager",
        select: "employeeName",
        model: "Employee",
      });

    if (!updatedEmployee) {
      return res.status(400).json({
        success: false,
        message: "Failed to update employee",
      });
    }

    // Update designation assignment status if changed
    const designationChanged =
      req.body.designation &&
      req.body.designation.toString() !==
        (
          checkEmployee.designation?._id || checkEmployee.designation
        )?.toString();
    const levelChanged =
      req.body.designationLevel !== checkEmployee.designationLevel;
    const statusChangedToInactive =
      ["resigned", "terminated"].includes(updatedEmployee.status) &&
      !["resigned", "terminated"].includes(checkEmployee.status);

    if (designationChanged || levelChanged || statusChangedToInactive) {
      const DesignationModel = require("../../model/Designation/Designation");

      // Cleanup old designation if it was changed or status became inactive
      if (checkEmployee.designation) {
        const oldDesId =
          checkEmployee.designation._id || checkEmployee.designation;
        const oldLevel = checkEmployee.designationLevel;
        const oldDesDoc = await DesignationModel.findById(oldDesId);

        if (oldDesDoc) {
          const othersWithSameRole = await Employee.countDocuments({
            _id: { $ne: id },
            designation: oldDesId,
            ...(oldDesDoc.type === "multi"
              ? { designationLevel: oldLevel }
              : {}),
            status: "working", // Only count working employees
          });

          if (othersWithSameRole === 0) {
            if (oldDesDoc.type === "multi" && oldLevel) {
              await DesignationModel.updateOne(
                { _id: oldDesId, "levels.level": oldLevel },
                { $set: { "levels.$.isAssigned": false } }
              );
            } else if (oldDesDoc.type === "single") {
              await DesignationModel.updateOne(
                { _id: oldDesId },
                { $set: { isAssigned: false } }
              );
            }
          }
        }
      }

      // Assign new designation if status is working
      if (updatedEmployee.status === "working" && updatedEmployee.designation) {
        const newDesDoc = await DesignationModel.findById(
          updatedEmployee.designation
        );
        if (newDesDoc) {
          if (newDesDoc.type === "multi" && updatedEmployee.designationLevel) {
            await DesignationModel.updateOne(
              {
                _id: updatedEmployee.designation,
                "levels.level": updatedEmployee.designationLevel,
              },
              { $set: { "levels.$.isAssigned": true } }
            );
          } else if (newDesDoc.type === "single") {
            await DesignationModel.updateOne(
              { _id: updatedEmployee.designation },
              { $set: { isAssigned: true } }
            );
          }
        }
      }
    }

    // Handle email change if needed
    if (req.body.email && req.body.email !== checkEmployee.email) {
      await updateUserEmail(checkEmployee.email, updatedEmployee.email);
    }

    if (updatedEmployee.status !== checkEmployee.status) {
      const existingUser = await userModel.findOne({
        email: updatedEmployee.email,
      });

      // Handle resignation/termination (simple: set dates; also run immediate cleanup)
      if (["resigned", "terminated"].includes(updatedEmployee.status)) {
        const effectiveDate = req.body.dateOfResignation || new Date();
        // Ensure employee record has resignation date only
        await Employee.findByIdAndUpdate(
          id,
          { $set: { dateOfResignation: effectiveDate } },
          { new: true }
        );

        // Demote user account role to USER (no isActive field exists on user schema)
        if (existingUser) {
          existingUser.role = "USER";
          await existingUser.save();
        }

        // Immediate non-transactional cleanup of associations
        try {
          await cleanupEmployeeAssociations(id);
        } catch (e) {
          Logger.printError("Immediate simple offboarding cleanup failed", e);
        }

        // Log minimal history entry
        await Employee.logEvent(updatedEmployee._id, {
          event:
            updatedEmployee.status === "resigned" ? "RESIGNED" : "TERMINATED",
          actionBy: currentUser?._id,
          actionByName: currentUser?.employeeName || "System",
          note: req.body.terminationReason || "",
          employeeStatus: updatedEmployee.status,
          effectiveDate,
        });
      } else {
        // Handle other status changes
        await handleStatusChange(updatedEmployee, existingUser, req.body.email);
      }
    }

    // Log the update with detailed changes
    if (changes.length > 0) {
      await Employee.logEvent(updatedEmployee._id, {
        event: eventEnums.UPDATED,
        actionBy: currentUser?._id,
        actionByName: currentUser?.employeeName || "System",
        changedFields: changes,
        note: `Employee details updated by ${currentUser?.employeeName || "System"}`,
      });
    }

    res.status(200).json({
      employee: updatedEmployee,
      success: true,
      message: "Employee updated successfully",
    });
  } catch (error) {
    console.log(error);
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

// Helper function to update user email
const updateUserEmail = async (oldEmail, newEmail) => {
  await userModel.findOneAndUpdate({ email: oldEmail }, { email: newEmail });
};

// Helper function to handle status changes
const handleStatusChange = async (
  updatedEmployee,
  existingUser,
  newUserName
) => {
  const defaultPassword = await hashedPassword("1234");
  if (!existingUser && updatedEmployee.status === "working") {
    const usercreate = await userModel.create({
      email: updatedEmployee.email,
      password: defaultPassword,
      userName: newUserName,
      role: "USER",
    });
    if (usercreate) {
      Logger.printInfo(
        `User created with email: ${usercreate.email} successfully`
      );
    }
  } else if (
    existingUser &&
    (updatedEmployee.status === "pending" ||
      updatedEmployee.status === "resigned")
  ) {
    const userdelete = await userModel.findOneAndDelete({
      email: updatedEmployee.email,
    });
    if (userdelete) {
      Logger.printInfo(
        `User deleted with email: ${userdelete.email} successfully`
      );
    }
  }
};

// Helper function to convert Nepali date string to JavaScript Date
const parseNepaliDate = (nepaliDateStr) => {
  if (!nepaliDateStr) return new Date();

  // This is a simple conversion - you might need a more robust solution
  // that properly converts Nepali dates to Gregorian dates
  try {
    // Assuming format "YYYY/MM/DD" or "Month DD, YYYY"
    if (nepaliDateStr.match(/\d{4}\/\d{1,2}\/\d{1,2}/)) {
      // Convert YYYY/MM/DD to Date
      const [year, month, day] = nepaliDateStr.split("/").map(Number);
      // Note: Month is 0-indexed in JavaScript Date
      return new Date(year, month - 1, day);
    } else if (nepaliDateStr.match(/^[a-zA-Z]+ \d{1,2}, \d{4}$/)) {
      // Handle "Month DD, YYYY" format
      return new Date(nepaliDateStr);
    }
  } catch (e) {
    console.error("Error parsing date:", e);
  }

  // Fallback to current date if parsing fails
  return new Date();
};

// Helper function to create employee history
const createEmployeeHistory = async (oldEmployee, newEmployee) => {
  let effectiveDate = new Date(); // Default to current date
  let eventType;
  let remarks = ` `;

  if (newEmployee.status === "resigned" && oldEmployee.status !== "resigned") {
    eventType = "RESIGNED";
    effectiveDate = parseNepaliDate(newEmployee.dateOfResignation);
    const designationTitle =
      newEmployee.designation?.title || "Unknown Position";
    remarks += `Resigned from ${designationTitle}`;
  } else if (
    newEmployee.status !== "resigned" &&
    oldEmployee.status === "resigned"
  ) {
    eventType = "REJOINED";
    effectiveDate = parseNepaliDate(newEmployee.dateOfJoining);
    const designationTitle =
      newEmployee.designation?.title || "Unknown Position";
    remarks += `Rejoined from ${designationTitle}`;
  }

  // Handle designation change
  const newDesignationId = newEmployee.designation?._id?.toString();
  const oldDesignationId = oldEmployee.designation?._id?.toString();

  if (
    newDesignationId &&
    oldDesignationId &&
    newDesignationId !== oldDesignationId
  ) {
    eventType = "DESIGNATION_CHANGED";
    const newTitle = newEmployee.designation?.title || "Unknown Position";
    remarks = `Designation changed to ${newTitle}.`;
  }

  // Handle project change
  const newProjectId =
    newEmployee.project?._id?.toString() || newEmployee.project?.toString();
  const oldProjectId =
    oldEmployee.project?._id?.toString() || oldEmployee.project?.toString();

  if (newProjectId && oldProjectId && newProjectId !== oldProjectId) {
    eventType = "PROJECT_CHANGED";
    const projectName = newEmployee.project?.name || "a new project";
    remarks = `Assigned to Project ${projectName}.`;
  }

  if (eventType) {
    const historyData = {
      employee: newEmployee._id,
      eventType: eventType,
      remarks: remarks,
      employeeStatus: newEmployee.status,
      effectiveDate: effectiveDate,
    };

    // Only include project and designation if they exist
    if (newEmployee.project) {
      historyData.project = newEmployee.project._id || newEmployee.project;
    }
    if (newEmployee.designation) {
      historyData.designation =
        newEmployee.designation._id || newEmployee.designation;
    }

    await EmployeeHistoryModel.create(historyData);
  }
};

const updateEmployeeOnboarding = async (req, res) => {
  try {
    const employee = await Employee.updateEmployee();
    const result = await employeeOnboarding(name, email, payroll);
    return res.status(200).json({
      success: true,
      message: "Employee onboarding successful",
      result,
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "internal Server Error", error });
  }
};

const getEmployeeById = async (req, res) => {
  const { id } = req.params;

  let matchCondition = {};

  if (mongoose.Types.ObjectId.isValid(id)) {
    matchCondition = { _id: mongoose.Types.ObjectId(id) };
  } else if (!isNaN(id)) {
    matchCondition = { employeeNumber: Number(id) };
  } else {
    return res.status(400).json({ error: "Invalid id format" });
  }
  try {
    const result = await Employee.aggregate([
      { $match: matchCondition },
      {
        $lookup: {
          from: "designations",
          localField: "designation",
          foreignField: "_id",
          as: "designation",
        },
      },
      {
        $lookup: {
          from: "departments",
          localField: "department",
          foreignField: "_id",
          as: "department",
        },
      },
      {
        $lookup: {
          from: "projects",
          localField: "project",
          foreignField: "_id",
          as: "project",
        },
      },
      {
        $lookup: {
          from: "employees",
          localField: "reportingManager",
          foreignField: "_id",
          as: "reportingManager",
        },
      },
      {
        $lookup: {
          from: "emp_asset_reports",
          localField: "_id",
          foreignField: "employeeId",
          as: "auditHistory",
        },
      },
      {
        $addFields: {
          designation: { $arrayElemAt: ["$designation", 0] },
          department: { $arrayElemAt: ["$department", 0] },
          project: { $arrayElemAt: ["$project", 0] },
          reportingManager: {
            $arrayElemAt: ["$reportingManager", 0],
          },
          auditHistory: "$auditHistory",
        },
      },
    ]).exec();
    //TODO: Only to send the required data from backend to frontend
    const [employee] = result;
    res.status(200).json({ employee, success: true, message: "Single User" });
  } catch (err) {
    Logger.printError(err, req);
  }
};
const deleteEmployee = async (req, res) => {
  try {
    const { id } = req.params;
    const currentUser = req.user;
    const ipAddress = getClientIp(req);

    // First get the employee to log before deletion
    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    // Log the deletion
    await Employee.logEvent(employee._id, {
      event: eventEnums.DELETED,
      actionBy: currentUser?._id,
      actionByName: currentUser?.employeeName || "System",
      note: `Employee record deleted by ${currentUser?.employeeName || "System"}`,
    });

    // Soft delete the employee
    employee.isDeleted = true;
    employee.deletedAt = new Date();
    employee.deletedBy = currentUser?._id;
    await employee.save();

    // Optionally, deactivate the user account
    try {
      await userModel.findOneAndUpdate(
        { email: employee.email },
        { isActive: false },
        { new: true }
      );
    } catch (error) {
      Logger.printError("Error deactivating user account:", error);
    }

    res.status(200).json({
      success: true,
      message: "Employee deleted successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: process.env.NODE_ENV === "development" ? error.message : undefined,
    });
  }
};

const teamMembers = async (req, res) => {
  const projectTeam = req.query.projectTeam;

  try {
    const employees = await Employee.find(
      { "project.name": projectTeam },
      { employeeName: 1, email: 1 }
    );

    res.status(200).json({ employees });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Server Error" });
  }
};

//Request For updateing the personal Information by Employee Themself
const updateRequestByEmployee = async (req, res) => {
  const { id } = req.params;
  try {
    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ message: "Employee Not Found" });
    }

    const existiRequest = await UpdatedEmployee.findOne({
      employeeId: employee._id,
      status: "pending",
    });

    if (existiRequest) {
      throw new Error("Wait for Previous request to Approve.");
    }
    const updatedEmployee = new UpdatedEmployee({
      employeeId: employee._id,
      updatedFields: req.body,
      status: "pending",
    });

    await updatedEmployee.save();

    res
      .status(201)
      .json({ success: true, message: "Request Submitted", updatedEmployee });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const getAllUpdateRequestByEmployee = async (req, res) => {
  try {
    // Get all working employee IDs
    const workingEmployees = await Employee.find({ status: "working" }).select(
      "_id"
    );
    const workingEmployeeIds = workingEmployees.map((emp) => emp._id);

    let query;
    if (req.user.role === "ADMIN" || req.user.role === "MANAGER") {
      // Admins and Managers see all current pending requests
      query = { status: "pending", employeeId: { $in: workingEmployeeIds } };
    } else {
      // Normal users only see their own approved/rejected outcomes
      query = {
        employeeId: req.user.empId,
        status: { $in: ["accepted", "rejected"] },
        isReadByUser: { $ne: true }
      };
    }

    const updatedEmployees = await UpdatedEmployee.find(query);
    res.status(200).json({ updatedEmployees });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: "internal Server Error" });
  }
};

const processUpdateRequest = async (req, res) => {
  const { id } = req.params;
  const { action } = req.body;
  try {
    const updatedEmployee = await UpdatedEmployee.findOne({
      employeeId: mongoose.Types.ObjectId(id),
      status: "pending",
    });
    if (!updatedEmployee) {
      throw new Error("Update Request Not Found");
    }
    if (action === "accepted") {
      const employee = await Employee.findById(updatedEmployee.employeeId);

      if (!employee) {
        throw new Error("Employee Not Found");
      }
      // Prepare the fields to be updated
      const updateFields = {
        employeeName: updatedEmployee.updatedFields.employeeName,
        dob: updatedEmployee.updatedFields.dob,
        mobileNumber: updatedEmployee.updatedFields.mobileNumber,
        "emergency.name": updatedEmployee.updatedFields.contactName,
        "emergency.contact": updatedEmployee.updatedFields.contact,
        "emergency.relation": updatedEmployee.updatedFields.relation,
      };

      const result = await Employee.findByIdAndUpdate(
        employee._id,
        { $set: updateFields },
        { new: true }
      );

      if (!result) {
        throw new Error("Employee Not Found");
      }

      updatedEmployee.status = "accepted";
      await updatedEmployee.save();

      res.status(200).json({ success: true, message: "Employee Updated" });
    }
    if (action === "rejected") {
      updatedEmployee.status = "rejected";
      await updatedEmployee.save();

      res
        .status(200)
        .json({ success: true, message: "Update Request Rejected" });
    }
  } catch (error) {
    console.log(error);
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const getProjectAndTeam = async (req, res) => {
  try {
    const employees = await Employee.find(
      {},
      {
        project: 1,
        projectTeam: 1,
        reportingManager: 1,
        employeeNumber: 1,
        employeeName: 1,
        email: 1,
      }
    );

    const projectsWithTeam = {};

    // Loop through each employee to group them by project
    employees.forEach((employee) => {
      const { project, reportingManager } = employee;

      // Skip employees with missing project information
      if (!project || !project.name) {
        return;
      }

      const projectName = project.name;

      // Create a key for the project if it doesn't exist in the projectsWithTeam object
      if (!projectsWithTeam[projectName]) {
        projectsWithTeam[projectName] = {
          projectName: projectName,
          reportingManager: reportingManager || "Not Available",
        };
      }
    });

    res.status(200).json({
      projectsWithTeam: Object.values(projectsWithTeam), // Convert object values to an array
      message: "Found employee with project and its Team",
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal Server Error" });
  }
};

const getAllEmployeeId = async (req, res) => {
  try {
    const employees = await Employee.find({}, { _id: 0, employeeNumber: 1 });

    let employeeIds = employees.map((employee) => employee.employeeNumber);

    const largestNumber =
      employeeIds.length > 0 ? Math.max(...employeeIds) + 1 : 1;

    if (!employeeIds || employeeIds.length === 0) {
      employeeIds = [];
      return res.status(200).json({
        employeeIds,
        largestNumber,
        message: "Employee IDs is empty",
      });
    }

    // Send both employeeIds and largestNumber in the response
    res.status(200).json({ employeeIds, largestNumber });
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: "Server Error" });
  }
};

/*
const getReportingManagers = async (req, res) => {
  try {
    const managersEmail = await userModel.distinct("email", {
      role: { $in: ["MANAGER", "ADMIN"] },
      isDeveloper: { $ne: true },
    });

    // Base query
    let query = {
      email: { $in: managersEmail },
      status: "working",
    };

    // Exclude self if NOT admin
    if (req.user.role !== "ADMIN") {
      query._id = { $ne: req.user.empId };
    }

    const employee = await Employee.find(query, {
      employeeName: 1,
    });

    const reportingManagers = employee.map(({ _id, employeeName }) => ({
      value: _id,
      label: employeeName,
    }));

    res.status(200).json({ reportingManagers });
  } catch (error) {
    Logger.printError(error, req);
  }
};
*/

const getFilteredReportingManagers = async (req, res) => {
  try {
    const { empId } = req.user;
    const { currentView } = req.query;

    // If admin view, return all managers (existing behavior)
    if (currentView === "admin") {
      const managersEmail = await userModel.distinct("email", {
        role: { $in: ["MANAGER", "ADMIN"] },
        isDeveloper: { $ne: true },
      });

      let query = {
        status: "working",
        email: { $in: managersEmail },
      };

      const employees = await Employee.find(query, {
        employeeName: 1,
      });

      const reportingManagers = employees.map(({ _id, employeeName }) => ({
        value: _id,
        label: employeeName,
      }));

      res.status(200).json({ reportingManagers });
      return;
    }

    // For non-admin views, return user's direct reporting manager AND all admins
    const currentEmployee =
      await Employee.findById(empId).select("reportingManager");
    const reportingManagers = [];

    // Add all admins (working status, not developers)
    const adminsEmail = await userModel.distinct("email", {
      role: "ADMIN",
      isDeveloper: { $ne: true },
    });

    const admins = await Employee.find({
      status: "working",
      email: { $in: adminsEmail },
    }).select("employeeName");

    admins.forEach(({ _id, employeeName }) => {
      reportingManagers.push({
        value: _id,
        label: employeeName,
      });
    });

    // Add user's direct reporting manager if they exist and are working
    if (currentEmployee && currentEmployee.reportingManager) {
      const manager = await Employee.findOne({
        _id: currentEmployee.reportingManager,
        status: "working",
      }).select("employeeName");

      if (manager) {
        // Check if manager is already in the list (avoid duplicates)
        const exists = reportingManagers.some(
          (m) => m.value.toString() === manager._id.toString()
        );
        if (!exists) {
          reportingManagers.push({
            value: manager._id,
            label: manager.employeeName,
          });
        }
      }
    }

    res.status(200).json({ reportingManagers });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: "Internal server error" });
  }
};

const getEmployeeHistoryByEmployeeId = async (req, res) => {
  try {
    const { empid } = req.params;

    const getEmployeeHistory = await EmployeeHistoryModel.find({
      employee: mongoose.Types.ObjectId(empid),
    })
      .populate([
        { path: "employee", select: "employeeName" },
        { path: "designation", select: "title" },
        { path: "project", select: "name" },
      ])
      .sort({ createdAt: -1 })
      .exec();
    if (!getEmployeeHistory) {
      return res.status(404).json({
        success: false,
        message: "Employee History not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Employee History Fetched Successfully",
      data: getEmployeeHistory,
    });
  } catch (error) {
    console.error("Error fetching employee history:", error);
    res.status(500).json({
      success: false,
      message: "An error occurred while fetching employee history",
      error: error.message,
    });
  }
};

// Send HRMS welcome email with credentials

function createWelcomeEmailTemplate(name, email, password, employeeNumber) {
  const subject = "HRMS Login Credentials";
  const content = `
    <h2>Dear ${name},</h2>
    <p>Welcome aboard!</p>
    <p>Your profile has been successfully created in our Human Resource Management System (HRMS). Please find your login credentials below:</p>
    <ul>
      <li><strong>Employee Number:</strong> ${employeeNumber}</li>
      <li><strong>Username/Email:</strong> ${email}</li>
      <li><strong>Password:</strong> ${password}</li>
    </ul>
    <p>Kindly log in at: <a href="https://hrms.virtuosway.com">https://hrms.virtuosway.com</a></p>
    <p><strong>Important:</strong> For security reasons, you are required to change your password after your first login.</p>
    <p>If you encounter any issues accessing the system, please reach out to the HR or support team.</p>
    <p>Best regards,<br>HRD</p>
  `;
  return {
    subject,
    html: `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 800px; margin: 0 auto; padding: 20px; }
          .header { text-align: center; margin-bottom: 30px; }
          .logo { max-width: 200px; height: auto; }
          .content { background: #f9f9f9; padding: 24px; border-radius: 5px; }
          .footer { text-align: center; margin-top: 30px; font-size: 12px; color: #666; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <img src="https://virtuosway.com/static/media/Vlogo.32c7745febace4c77327.png" alt="Virtuosway Logo" class="logo">
          </div>
          <div class="content">
            ${content}
          </div>
          <div class="footer">
            <p>This is an automated message. Please do not reply to this email.</p>
            <p>&copy; ${new Date().getFullYear()} Virtuosway. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `,
  };
}

/**
 * Sends a welcome email to an employee and tracks the email status in history
 * @param {Object} req - Express request object
 * @param {Object} res - Express response object
 * @returns {Object} Response with success/error message
 */
const sendEmployeeWelcomeMail = async (req, res) => {
  const { id } = req.params;
  if (!id)
    return res
      .status(400)
      .json({ success: false, message: "Employee ID is required" });

  try {
    const employee = await Employee.findById(id);
    if (!employee)
      return res
        .status(404)
        .json({ success: false, message: "Employee not found" });

    const historyEntry = await EmployeeHistoryModel.create({
      employee: employee._id,
      event: "welcome_email_sent",
      actionBy: req.user?._id,
      actionByName: req.user?.employeeName || "System",
      note: "Welcome email initiated",
      effectiveDate: new Date(),
      mailDetails: {
        to: [employee.email],
        subject: "Welcome to Virtuosway HRMS",
        status: "pending",
        template: "welcome_email",
      },
    });

    try {
      const { subject, html } = createWelcomeEmailTemplate(
        employee.employeeName,
        employee.email,
        "1234",
        employee.employeeNumber
      );

      historyEntry.mailDetails.subject = subject;
      await historyEntry.save();

      await sendEmail(subject, html, [employee.email], true, false);

      historyEntry.mailDetails.status = "sent";
      historyEntry.mailDetails.sentAt = new Date();
      historyEntry.note = "Welcome email sent successfully";
      await historyEntry.save();

      return res.status(200).json({
        success: true,
        message: "Welcome email sent successfully",
        historyId: historyEntry._id,
      });
    } catch (error) {
      historyEntry.mailDetails.status = "failed";
      historyEntry.mailDetails.error = error.message;
      historyEntry.mailDetails.sentAt = new Date();
      historyEntry.note = `Failed to send welcome email: ${error.message}`;
      await historyEntry.save();

      Logger.printError(`Failed to send welcome email: ${error.message}`);
      throw error;
    }
  } catch (error) {
    Logger.printError(error, req);
    return res.status(500).json({
      success: false,
      message: error.message || "Failed to process welcome email request",
    });
  }
};

const getEmployeesByReportingManager = async (req, res) => {
  try {
    const { managerId } = req.params;

    if (!managerId) {
      return res.status(400).json({
        success: false,
        message: "Manager ID is required",
      });
    }

    const employees = await Employee.find({
      reportingManager: managerId,
      status: "working",
    })
      .populate("designation", ["title"])
      .populate("department", ["departmentName"])
      .populate("project", ["name"])
      .populate("reportingManager", ["employeeName"])
      .sort({ employeeName: 1 });

    res.status(200).json({
      employee: employees,
      success: true,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Internal Server Error",
    });
  }
};

module.exports = {
  checkEmail,
  getEmployee,
  addEmployee,
  updateEmployee,
  getEmployeeById,
  deleteEmployee,
  teamMembers,
  updateRequestByEmployee,
  processUpdateRequest,
  getAllUpdateRequestByEmployee,
  updateEmployeeOnboarding,
  getProjectAndTeam,
  getAllEmployeeId,
  // getReportingManagers, // Legacy - commented out
  getFilteredReportingManagers,
  getEmployeeHistoryByEmployeeId,
  sendEmployeeWelcomeMail,
  getEmployeesByShift,
  getEmployeesByReportingManager,
};
