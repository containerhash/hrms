const mongoose = require("mongoose");
const {
  Onboarding,
  onboardingStatus,
  applicantModel: Applicant,
} = require("../../model/Jobs");
const Designation = require("../../model/Designation/Designation");
const { Employee } = require("../../model/Employee/Employee");
const {
  EmployeeHistoryModel,
} = require("../../model/Employee/EmployeeHistory");
const userModel = require("../../model/Users/userModals");
const { sendEmail } = require("../../Utils/notify");
const { hashedPassword } = require("../../Utils/authServices");
const { generateNextEmployeeNumber } = require("../../Utils/employeeUtils");
const {
  formatDateYYYYMMDDDashed,
  changeToNepaliDate,
} = require("../../Utils/dateUtils");

// Helper function to check if date is already in Nepali BS format
const isNepaliDate = (dateString) => {
  if (!dateString) return false;
  // Check if the date matches Nepali BS format (YYYY/MM/DD with year >= 2000)
  // Must use slashes, not dashes, to avoid confusion with English dates
  const bsDatePattern = /^20[0-9]{2}\/[0-1][0-9]\/[0-3][0-9]$/;
  if (!bsDatePattern.test(dateString)) {
    return false;
  }

  const year = parseInt(dateString.split("/")[0]);
  // Nepali BS years start from 2000 onwards
  const isValidYear = year >= 2000 && year <= 2090;
  return isValidYear;
};

// Helper function to safely convert date to Nepali format
const safeChangeToNepaliDate = (date) => {
  if (!date) return changeToNepaliDate(new Date());

  // If date is already in Nepali format, return as is
  if (typeof date === "string" && isNepaliDate(date)) {
    return date;
  }

  // Check if date looks like Nepali date but uses dashes instead of slashes
  if (
    typeof date === "string" &&
    /^20[0-9]{2}-[0-1][0-9]-[0-3][0-9]$/.test(date)
  ) {
    const year = parseInt(date.split("-")[0]);
    if (year >= 2000 && year <= 2090) {
      return date.replace(/-/g, "/");
    }
  }

  // Otherwise convert from English to Nepali
  return changeToNepaliDate(date);
};
const path = require("path");
const fs = require("fs");
const handlebars = require("handlebars");
const Logger = require("../../../logger")("onboardingController");
const { eventEnums } = require("../../model/Employee/EmployeeHistory");

// Load email template
const emailTemplate = fs.readFileSync(
  path.join(__dirname, "../../../emailTemplate/onboardingInvite.hbs"),
  "utf8"
);
const template = handlebars.compile(emailTemplate);

/**
 * Create a new onboarding record
 */
const createOnboarding = async (req, res) => {
  try {
    const { applicantId, expectedJoiningDate, ...onboardingData } = req.body;

    // Get the user ID from the authenticated request (set by verifyToken middleware)
    if (!req.user || !req.user.id) {
      return res
        .status(401)
        .json({ success: false, message: "User not authenticated" });
    }
    const createdBy = req.user.id; // verifyToken sets user.id (not _id)

    if (!applicantId) {
      return res
        .status(400)
        .json({ success: false, message: "applicantId is required" });
    }

    if (!expectedJoiningDate) {
      return res
        .status(400)
        .json({ success: false, message: "expectedJoiningDate is required" });
    }

    // Generate the next employee number
    const nextEmployeeNumber = await generateNextEmployeeNumber();

    // Get applicant and designation details
    const [applicant, designation] = await Promise.all([
      Applicant.findById(applicantId),
      Designation.findById(onboardingData.designation),
    ]);

    if (!applicant) {
      return res.status(404).json({
        success: false,
        message: "Applicant not found",
      });
    }

    if (!designation) {
      return res.status(404).json({
        success: false,
        message: "Designation not found",
      });
    }

    // Create onboarding with required fields and generated employee number
    const onboarding = new Onboarding({
      ...onboardingData,
      applicantId,
      fullName: applicant.fullName,
      email: applicant.email,
      officialEmail: onboardingData.officialEmail || null,
      employeeNumber: nextEmployeeNumber,
      createdBy,
      status: onboardingStatus.PENDING,
      expectedJoiningDate: new Date(expectedJoiningDate) || new Date(),
      designation: onboardingData.designation,
      designationLevel: onboardingData.designationLevel,
      // Ensure required fields have default values if not provided
      currentEmployment: {
        startDate: onboardingData.currentEmployment?.startDate || new Date(),
        employmentCategory:
          onboardingData.currentEmployment?.employmentCategory || "full_time",
        employmentType:
          onboardingData.currentEmployment?.employmentType || "temporary",
        designation: onboardingData.currentEmployment?.designation,
        designationLevel:
          onboardingData.currentEmployment?.designationLevel ||
          onboardingData.designationLevel,
        remarks:
          onboardingData.currentEmployment?.remarks || "Onboarding in progress",
        createdBy: createdBy,
      },
      // Set other required fields with defaults if not provided
      phone: onboardingData.phone || "",
      address: onboardingData.address || "",
      city: onboardingData.city || "",
      position: designation?.title || "New Employee",
    });

    await onboarding.save();

    res.status(201).json({
      success: true,
      data: onboarding,
      message: "Onboarding profile created successfully",
      nextEmployeeNumber, // Return the generated employee number
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to create onboarding profile",
      error: error.message,
    });
  }
};

/**
 * Send onboarding invitation email
 */
const sendOnboardingInvite = async (req, res) => {
  try {
    const { onboardingId } = req.params;
    const onboarding = await Onboarding.findById(onboardingId).populate(
      "applicantId",
      "email fullName"
    );

    if (!onboarding) {
      return res.status(404).json({
        success: false,
        message: "Onboarding record not found",
      });
    }

    // Update onboarding status to in progress
    const updatedOnboarding = await Onboarding.findByIdAndUpdate(
      onboardingId,
      {
        status: onboardingStatus.IN_PROGRESS,
        inviteSentAt: new Date(),
      },
      { new: true }
    );

    // Prepare onboarding email (without HRMS access)
    const emailHtml = template({
      name: onboarding.fullName,
      position: onboarding.position,
      currentYear: new Date().getFullYear(),
    });

    // Send onboarding email
    await sendEmail(
      `Welcome to Virtuosway - Complete Your Onboarding`,
      emailHtml,
      [onboarding.email],
      true,
      false
    );

    res.status(200).json({
      success: true,
      message: "Onboarding invitation sent successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to send onboarding invitation",
      error: error.message,
    });
  }
};

/**
 * Get onboarding details by ID
 */
const getOnboarding = async (req, res) => {
  try {
    const { id } = req.params;
    const onboarding = await Onboarding.findById(id)
      .populate("applicantId")
      .populate("designation", "title")
      .populate("department", "departmentName")
      .populate("project", "name")
      .populate("reportingManager", "employeeName");

    if (!onboarding) {
      return res.status(404).json({
        success: false,
        message: "Onboarding record not found",
      });
    }

    res.status(200).json({
      success: true,
      data: onboarding,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to fetch onboarding details",
      error: error.message,
    });
  }
};

/**
 * Get onboarding records by status
 */
const getOnboardingsByStatus = async (req, res) => {
  try {
    const { status } = req.query;

    let query = {};

    // If status is 'pending', include both 'pending' and 'in_progress' records
    if (status === "pending") {
      query = { status: { $in: ["pending", "in_progress"] } };
    }
    // If another status is provided, filter by that status
    else if (status) {
      query = { status };
    }
    // If no status is provided, return all onboardings

    const onboardings = await Onboarding.find(query)
      .select(
        "applicantId fullName email employeeNumber currentEmployment phone address city position status expectedJoiningDate createdAt updatedAt"
      )
      .populate({
        path: "currentEmployment.designation",
        select: "title",
        model: "Designation",
      })
      .populate({
        path: "designation",
        select: "title",
        model: "Designation",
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
      })
      .sort({ createdAt: -1 });

    res.status(200).json({
      success: true,
      count: onboardings.length,
      data: onboardings,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to fetch onboarding records",
      error: error.message,
    });
  }
};

/**
 * Update onboarding details
 */
const updateOnboarding = async (req, res) => {
  try {
    const { id } = req.params;
    const { updates } = req.body;
    let onboarding;

    // Handle nested updates for currentEmployment
    if (updates.currentEmployment) {
      // If designation is being updated in currentEmployment, update the root designation as well
      if (updates.currentEmployment.designation) {
        updates.designation = updates.currentEmployment.designation;
      }

      // Use $set operator for nested updates
      const updateObj = { $set: {} };

      // Add all root level updates to $set
      Object.keys(updates).forEach((key) => {
        if (key !== "currentEmployment") {
          updateObj.$set[key] = updates[key];
        }
      });

      // Add nested currentEmployment updates
      Object.keys(updates.currentEmployment).forEach((key) => {
        updateObj.$set[`currentEmployment.${key}`] =
          updates.currentEmployment[key];
      });

      onboarding = await Onboarding.findByIdAndUpdate(id, updateObj, {
        new: true,
        runValidators: true,
      });
    } else {
      // Handle non-nested updates
      onboarding = await Onboarding.findByIdAndUpdate(
        id,
        { $set: updates },
        {
          new: true,
          runValidators: true,
        }
      );
    }

    if (!onboarding) {
      return res.status(404).json({
        success: false,
        message: "Onboarding record not found",
      });
    }

    res.status(200).json({
      success: true,
      data: onboarding,
      message: "Onboarding details updated successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to update onboarding details",
      error: error.message,
    });
  }
};

/**
 * Complete onboarding and create employee
 */
const completeOnboarding = async (req, res) => {
  try {
    const { id } = req.params;
    const { employeeDetails, ...onboardingUpdates } = req.body;
    const currentUser = req.user;
    const ipAddress = req.ip || req.connection.remoteAddress;

    // Find and validate onboarding
    const onboarding = await Onboarding.findById(id);
    if (!onboarding) {
      return res.status(404).json({
        success: false,
        message: "Onboarding record not found",
      });
    }

    // Guard against duplicate completion
    if (onboarding.status === onboardingStatus.COMPLETED) {
      return res.status(400).json({
        success: false,
        message: "Onboarding already completed. Employee was already created.",
      });
    }

    // If employeeDetails are provided, use them; otherwise use existing onboarding data
    let employeeData;
    if (employeeDetails) {
      employeeData = {
        // Basic Info — form data overrides DB data
        employeeName: employeeDetails.employeeName || onboarding.fullName,
        email:
          employeeDetails.email || onboarding.officialEmail || onboarding.email,
        personalEmail:
          employeeDetails.personalEmail ||
          onboarding.personalEmail ||
          onboarding.email,
        mobileNumber: employeeDetails.mobileNumber || onboarding.phone,
        dob: employeeDetails.dob || undefined,
        gender: employeeDetails.gender || onboarding.gender,

        // Employment Details — form data overrides
        employeeNumber:
          employeeDetails.employeeNumber || onboarding.employeeNumber,
        designation: employeeDetails.designation || onboarding.designation,
        department: employeeDetails.department || onboarding.department,
        reportingManager:
          employeeDetails.reportingManager || onboarding.reportingManager,
        project: employeeDetails.project || onboarding.project,
        dateOfJoining: employeeDetails.dateOfJoining || undefined,
        confirmationDate: employeeDetails.confirmationDate || undefined,

        // Probation — from form
        probation: employeeDetails.probation || undefined,

        // Emergency — from form
        emergency:
          employeeDetails.emergency || onboarding.emergencyContact || {},

        // Payroll — from form
        payroll: employeeDetails.payroll || {
          bankMeta: {},
        },

        // Employment type from onboarding record
        currentEmployment: {
          employmentCategory:
            onboarding.currentEmployment?.employmentCategory || "full_time",
          employmentType:
            onboarding.currentEmployment?.employmentType || "temporary",
          startDate: onboarding.currentEmployment?.startDate,
          endDate: onboarding.currentEmployment?.endDate,
          designation: employeeDetails.designation || onboarding.designation,
          remarks: "Onboarded through system",
          createdBy: req.user?.id,
          isCurrent: true,
        },

        // Status
        status: "working",
        onboardingStatus: "onboarded",
      };

      console.log("[completeOnboarding] Step 3b: Built employeeData:", {
        email: employeeData.email,
        personalEmail: employeeData.personalEmail,
        employeeNumber: employeeData.employeeNumber,
        employeeName: employeeData.employeeName,
      });
    } else {
      // Fallback to original behavior — generate employee data from onboarding
      employeeData = onboarding.toEmployeeData();
    }

    // Ensure all required fields are present
    if (!employeeData.employeeNumber) {
      throw new Error("Employee number is required");
    }

    if (!employeeData.currentEmployment) {
      throw new Error("Employment details are required");
    }

    if (!employeeData.email) {
      throw new Error("Email is required");
    }

    // Update applicant status to 'hired' and log change
    if (onboarding.applicantId) {
      const applicant = await Applicant.findById(onboarding.applicantId);
      if (applicant) {
        const oldStatus = applicant.status;
        applicant.status = "hired";
        applicant.hiredDate = new Date();
        await applicant.save();

        // Log the status change in applicant history
        await applicant.trackChange(
          currentUser.id,
          "applicant_status_changed",
          `Status changed from ${oldStatus} to hired - Employee #${employeeData.employeeNumber} created`
        );
      }
    }

    // Set default values for required fields if not provided
    employeeData.onboardingStatus = "onboarded";
    employeeData.status = "working";

    // Check for existing employee
    const existingEmployee = await Employee.findOne({
      $or: [
        { employeeNumber: employeeData.employeeNumber },
        { email: employeeData.email },
      ],
    });

    if (existingEmployee) {
      const conflictField =
        existingEmployee.employeeNumber === employeeData.employeeNumber
          ? "employeeNumber"
          : "email";
      return res.status(409).json({
        success: false,
        message: `Employee with this ${conflictField} already exists`,
      });
    }

    // Apply any additional onboarding updates
    if (Object.keys(onboardingUpdates).length > 0) {
      await Onboarding.findByIdAndUpdate(
        id,
        { $set: onboardingUpdates },
        { new: true }
      );
    }

    // Prepare employee data with required fields and defaults
    const employeePayload = {
      ...employeeData,
      // Link to original applicant
      applicantId: onboarding.applicantId,
      onboardingId: onboarding._id,
      // Tracking info
      _createdBy: req.user?.id,
      _createdByName: req.user?.employeeName || "System",
      _ipAddress: ipAddress || "0.0.0.0",
      onboardingCompletedAt: new Date(),
    };

    // Set default HR department if not provided
    if (!employeePayload.department) {
      employeePayload.department = "660bee532177cf10406f5288"; // Default HR department ID
    }

    // Validate required fields
    if (!employeePayload.designation) {
      throw new Error("Designation is required for employee creation");
    }

    // Create the employee
    const employee = new Employee(employeePayload);

    // Save the employee
    await employee.save();
    console.log("[completeOnboarding] : Employee created:", employee._id);

    // Create employment history entry in EmployeeHistory collection
    const employmentHistory = new EmployeeHistoryModel({
      employee: employee._id,
      event: "onboarded",
      eventType: "NEW_JOINEE",
      designation:
        employeeData.currentEmployment?.designation || employeeData.designation,
      newStatus: "working",
      note: "Employee onboarded through system",
      effectiveDate: changeToNepaliDate(new Date()),
      actionBy: req.user?.id,
      actionByName: req.user?.employeeName || "System",
      ipAddress: ipAddress,
      changedFields: [
        {
          field: "status",
          newValue: "working",
        },
        {
          field: "designation",
          newValue:
            employeeData.currentEmployment?.designation ||
            employeeData.designation,
        },
      ],
    });

    try {
      // Save the employment history
      const savedHistory = await employmentHistory.save();

      // Link the employment history to the employee
      await Employee.findByIdAndUpdate(employee._id, {
        $push: {
          employmentHistory: savedHistory._id,
        },
      });
    } catch (error) {
      console.error("Error saving employment history:", error);
      // Continue with employee creation even if history fails
    }

    // Log employee creation
    await Employee.logEvent(employee._id, {
      event: "created",
      eventType: "EMPLOYEE_CREATED",
      actionBy: currentUser?._id,
      actionByName: currentUser?.employeeName || "System",
      note: "Employee created through onboarding process",
      employeeStatus: "working",
      effectiveDate: changeToNepaliDate(new Date()),
      changedFields: Object.keys(employeeData).reduce(
        (acc, key) => ({
          ...acc,
          [key]: { newValue: employeeData[key] },
        }),
        {}
      ),
    });

    // Create user account
    try {
      const password = "1234";

      // Check if user already exists
      const existingUser = await userModel.findOne({ email: employee.email });
      if (existingUser) {
        console.log(
          `User account already exists for email: ${employee.email}, skipping creation`
        );
        await Employee.logEvent(employee._id, {
          event: eventEnums.ACCOUNT_EXISTS,
          actionBy: currentUser?._id,
          actionByName: currentUser?.employeeName || "System",
          note: "User account already exists, skipping creation",
          employeeStatus: "working",
          effectiveDate: changeToNepaliDate(new Date()),
        });
      } else {
        const user = await userModel.create({
          email: employee.email,
          password: await hashedPassword(password),
          userName: employee.email,
          role: "USER",
        });

        // Log account creation
        await Employee.logEvent(employee._id, {
          event: eventEnums.ACCOUNT_CREATED,
          actionBy: currentUser?._id,
          actionByName: currentUser?.employeeName || "System",
          note: "User account created through onboarding",
          employeeStatus: "working",
          effectiveDate: changeToNepaliDate(new Date()),
        });
      }
    } catch (userError) {
      Logger.printError(`Error creating user account: ${userError}`, req);
      // Continue even if user creation fails, as this can be handled later
    }

    // Update onboarding status
    onboarding.status = onboardingStatus.COMPLETED;
    onboarding.employeeId = employee._id;
    onboarding.completedAt = new Date();
    await onboarding.save();

    // Send welcome email
    try {
      const welcomeEmail = await sendEmail(
        `Welcome to Virtuosway`,
        template({
          name: employee.employeeName,
          position: employee.designation,
          email: employee.email,
          temporaryPassword: "1234",
          hrmsLink: process.env.FRONTEND_URL || "hrms.virtuosway.com",
          currentYear: new Date().getFullYear(),
        }),
        [employee.email],
        true,
        false
      );

      // Log email sent
      if (welcomeEmail) {
        await Employee.logEvent(employee._id, {
          event: eventEnums.WELCOME_EMAIL_SENT,
          actionBy: currentUser?._id,
          actionByName: currentUser?.employeeName || "System",
          note: "Welcome email sent to employee",
          effectiveDate: changeToNepaliDate(new Date()),
        });
      }
    } catch (emailError) {
      Logger.printError(`Error sending welcome email: ${emailError}`, req);
      // Continue even if email sending fails
    }

    res.status(200).json({
      success: true,
      data: {
        employeeId: employee._id,
        onboardingId: onboarding._id,
        employeeNumber: employee.employeeNumber,
        email: employee.email,
      },
      message: "Onboarding completed and employee created successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to complete onboarding",
      error: error.message,
    });
  }
};

/**
 * Mark onboarding as did not join
 */
const markAsDidNotJoin = async (req, res) => {
  try {
    const { id } = req.params;
    const { reason } = req.body;
    const currentUser = req.user;

    // Find and validate onboarding
    const onboarding = await Onboarding.findById(id);
    if (!onboarding) {
      return res.status(404).json({
        success: false,
        message: "Onboarding record not found",
      });
    }

    // Check if onboarding is already in a terminal state
    if (onboarding.status === onboardingStatus.COMPLETED) {
      return res.status(400).json({
        success: false,
        message: "Cannot mark completed onboarding as did not join",
      });
    }

    if (onboarding.status === onboardingStatus.DID_NOT_JOIN) {
      return res.status(400).json({
        success: false,
        message: "Onboarding is already marked as did not join",
      });
    }

    // Update onboarding status to did_not_join
    await onboarding.updateStatus(
      onboardingStatus.DID_NOT_JOIN,
      currentUser,
      reason
    );

    // Update applicant status to reflect did not join
    if (onboarding.applicantId) {
      const applicant = await Applicant.findById(onboarding.applicantId);
      if (applicant) {
        const oldStatus = applicant.status;
        applicant.status = "did_not_join";
        applicant.didNotJoinDate = new Date();
        applicant.didNotJoinReason = reason;
        await applicant.save();

        // Log the status change in applicant history
        await applicant.trackChange(
          currentUser.id,
          "applicant_status_changed",
          `Status changed from ${oldStatus} to did_not_join - Reason: ${reason || "Not provided"}`
        );
      }
    }

    res.status(200).json({
      success: true,
      message: "Onboarding marked as did not join successfully",
      data: onboarding,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to mark onboarding as did not join",
      error: error.message,
    });
  }
};

/**
 * Delete an onboarding record by ID
 */
const deleteOnboarding = async (req, res) => {
  try {
    const { id } = req.params;

    // Find and delete the onboarding record
    const deletedOnboarding = await Onboarding.findByIdAndDelete(id);

    if (!deletedOnboarding) {
      return res.status(404).json({
        success: false,
        message: "Onboarding record not found",
      });
    }

    res.status(200).json({
      success: true,
      message: "Onboarding record deleted successfully",
      data: { id: deletedOnboarding._id },
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to delete onboarding record",
      error: error.message,
    });
  }
};

/**
 * Create a new onboarding email template (.hbs file)
 * Saves the template to emailTemplate/FrontendTemplates/onboardingTemplates/
 */
const createOnboardingTemplate = async (req, res) => {
  try {
    const { title, trigger, subject, body } = req.body;

    if (!title || !subject || !body) {
      return res.status(400).json({
        success: false,
        message: "title, subject, and body are required",
      });
    }

    // Validate variables in body
    const allowedVariables = [
      // Basic Info
      "{{fullName}}",
      "{{email}}",
      "{{officialEmail}}",
      "{{phone}}",
      "{{address}}",
      "{{city}}",
      "{{position}}",
      "{{dateOfBirth}}",
      "{{gender}}",
      "{{employeeNumber}}",
      // Employee Details
      "{{employmentCategory}}",
      "{{employmentType}}",
      "{{contractStartDate}}",
      "{{contractEndDate}}",
      "{{expectedJoiningDate}}",
      "{{actualJoiningDate}}",
      "{{panNumber}}",
      "{{ssfNumber}}",
      "{{bankName}}",
      "{{accountNumber}}",
      "{{branch}}",
      "{{accountType}}",
      // Nested Objects
      "{{currentEmployment.startDate}}",
      "{{currentEmployment.employmentCategory}}",
      "{{currentEmployment.employmentType}}",
      "{{currentEmployment.designation}}",
      "{{currentEmployment.designationLevel}}",
      "{{currentEmployment.remarks}}",
      "{{emergencyContact.name}}",
      "{{emergencyContact.relation}}",
      "{{emergencyContact.phone}}",
      // Probation Details
      "{{probation.type}}",
      "{{probation.duration}}",
      "{{probation.startDate}}",
      "{{probation.endDate}}",
    ];

    const foundVariables = body.match(/\{\{[^}]+\}\}/g) || [];
    const invalidVariables = foundVariables.filter(
      (variable) => !allowedVariables.includes(variable)
    );

    if (invalidVariables.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Invalid variables found: ${invalidVariables.join(", ")}. Only allowed variables can be used.`,
        invalidVariables,
      });
    }

    // Sanitize the title to create a valid filename (camelCase, no spaces/special chars)
    const fileName =
      title
        .trim()
        .replace(/[^a-zA-Z0-9 ]/g, "")
        .split(" ")
        .map((word, idx) =>
          idx === 0
            ? word.toLowerCase()
            : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()
        )
        .join("") + ".hbs";

    const templateDir = path.join(
      __dirname,
      "../../../emailTemplate/FrontendTemplates/onboardingTemplates"
    );

    // Ensure directory exists
    if (!fs.existsSync(templateDir)) {
      fs.mkdirSync(templateDir, { recursive: true });
    }

    const filePath = path.join(templateDir, fileName);

    // Check if a template with this name already exists
    if (fs.existsSync(filePath)) {
      return res.status(409).json({
        success: false,
        message: `A template with the name "${title}" already exists`,
      });
    }

    // Register a split helper for handlebars if not already registered
    if (!handlebars.helpers.split) {
      handlebars.registerHelper("split", function (str, separator) {
        return str ? str.split(separator) : [];
      });
    }

    // Process body to preserve line breaks
    const processedBody = body
      .split("\n")
      .map((line) => {
        if (line.trim() === "") {
          return '<p style="color: #4b5563; line-height: 1.75; margin: 4px 0; min-height: 1px;">&nbsp;</p>';
        } else {
          return `<p style="color: #4b5563; line-height: 1.75; margin: 8px 0;">${line}</p>`;
        }
      })
      .join("");

    // Build the .hbs HTML email template content with proper line break handling
    const hbsContent = `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${subject}</title>
    <style>
        body {
            font-family: 'Arial', sans-serif;
            line-height: 1.6;
            color: #333;
            margin: 0;
            padding: 0;
        }
        .container {
            max-width: 600px;
            margin: 0 auto;
            padding: 20px;
        }
        .header {
            text-align: center;
            margin-bottom: 30px;
        }
        .logo {
            max-width: 200px;
            height: auto;
        }
        .content {
            background: #f9f9f9;
            padding: 24px;
            border-radius: 5px;
        }
        .footer {
            text-align: center;
            margin-top: 30px;
            font-size: 12px;
            color: #666;
            border-top: 1px solid #e0e0e0;
            padding-top: 20px;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <img src="https://virtuosway.com/static/media/Vlogo.32c7745febace4c77327.png" alt="Virtuosway Logo" class="logo">
        </div>
        <div class="content" style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 20px; border: 1px solid #e0e0e0; border-radius: 5px;">
            <h2 style="color: #1a3c6e;">${subject}</h2>
            ${processedBody}
            <p>Best regards,<br>HR Team - Virtuosway</p>
        </div>
        <div class="footer">
            <p>&copy; {{currentYear}} Virtuosway. All rights reserved.</p>
            <p>This is an automated message, please do not reply to this email.</p>
        </div>
    </div>
</body>
</html>`;

    fs.writeFileSync(filePath, hbsContent, "utf8");

    Logger.printInfo(`Onboarding email template created: ${fileName}`, req);

    res.status(201).json({
      success: true,
      message: "Email template created successfully",
      data: {
        fileName,
        title,
        trigger,
        subject,
      },
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Failed to create email template",
      error: error.message,
    });
  }
};

module.exports = {
  createOnboarding,
  sendOnboardingInvite,
  getOnboarding,
  getOnboardingsByStatus,
  updateOnboarding,
  completeOnboarding,
  markAsDidNotJoin,
  deleteOnboarding,
  createOnboardingTemplate,
};
