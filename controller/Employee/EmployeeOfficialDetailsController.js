const mongoose = require("mongoose");
const moment = require("moment");
const User = require("../../model/Users/userModals");

// Helper function to calculate duration between dates in months
function getDurationInMonths(startDate, endDate) {
  if (!startDate || !endDate) return null;
  const start = moment(startDate);
  const end = moment(endDate);
  return end.diff(start, "months") + 1; // +1 to include both start and end months
}

const {
  formatDateYYYYMMDD,
  changeToNepaliDate,
} = require("../../Utils/dateUtils");
const {
  EmployeeOfficialDetails,
  EmploymentCategory,
  EmploymentType,
  ChangeType,
  EmploymentStatus,
  Status,
} = require("../../model/Employee/EmployeeOfficialDetails");

const EmployeeStatus = Status;
const { Employee } = require("../../model/Employee/Employee");
const { EmployeeHistory } = require("../../model/Employee/EmployeeHistory");
const { EventType } = require("../../model/Employee/EmployeeHistory");
const { Department } = require("../../model/Department/Department");
const { Designation } = require("../../model/Designation/Designation");
const { Project } = require("../../model/manageProject/project");
const { validationResult } = require("express-validator");
const { sendError, sendSuccess } = require("../../Utils/response.utils");

// Helper function to format date
const formatDate = (date) => {
  if (!date) return "";
  return new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
};

// Helper to get the current active record for an employee
const getCurrentOfficialDetails = async (employeeId) => {
  return await EmployeeOfficialDetails.findOne({
    employee: employeeId,
    isActive: true,
  }).sort({ changeDate: -1 });
};

// Validate employment transition rules
const validateEmploymentTransition = (currentStatus, newChangeType) => {
  const validTransitions = {
    [ChangeType.JOB_OFFER]: [],
    [ChangeType.JOINED]: [ChangeType.JOB_OFFER],
    [ChangeType.PROBATION_START]: [ChangeType.JOINED],
    [ChangeType.PROBATION_END]: [ChangeType.PROBATION_START],
    [ChangeType.CONTRACT_EXTENSION]: [
      ChangeType.CONTRACT_START,
      ChangeType.CONTRACT_EXTENSION,
    ],
    [ChangeType.PROMOTION]: [
      ChangeType.JOINED,
      ChangeType.PROBATION_END,
      ChangeType.REGULARIZATION,
      ChangeType.PROMOTION,
    ],
    [ChangeType.REGULARIZATION]: [ChangeType.PROBATION_END],
    [ChangeType.RESIGNATION]: [
      ChangeType.JOINED,
      ChangeType.PROBATION_END,
      ChangeType.REGULARIZATION,
      ChangeType.PROMOTION,
    ],
    [ChangeType.TERMINATION]: [
      ChangeType.JOINED,
      ChangeType.PROBATION_START,
      ChangeType.PROBATION_END,
      ChangeType.REGULARIZATION,
    ],
    [ChangeType.REHIRED]: [
      ChangeType.RESIGNATION,
      ChangeType.TERMINATION,
      ChangeType.CONTRACT_END,
    ],
  };

  if (newChangeType === ChangeType.JOB_OFFER && !currentStatus) return true; // First record
  if (!validTransitions[newChangeType]) return false;

  return validTransitions[newChangeType].includes(currentStatus);
};

const createEmploymentRecord = async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return sendError(res, "Validation failed", 400, errors.array());
    }

    const employeeId = req.params.employeeId || req.body.employee;
    const userId = req.user?._id;

    if (!employeeId) {
      return sendError(res, "Employee ID is required");
    }

    // Get current active record
    const currentRecord = await getCurrentOfficialDetails(employeeId);

    // Validate transition
    if (
      !validateEmploymentTransition(
        currentRecord?.changeType,
        req.body.changeType
      )
    ) {
      return sendError(
        res,
        `Invalid employment status transition from ${currentRecord?.changeType || "none"} to ${req.body.changeType}`
      );
    }

    // Prepare new record data
    const recordData = {
      ...req.body,
      employee: employeeId,
      changeInitiatedBy: userId,
      changeDate: req.body.changeDate || new Date(),
      isActive: true,
    };

    // If this is a new employee, generate employee number
    if (req.body.changeType === ChangeType.JOINED) {
      const lastEmployee = await EmployeeOfficialDetails.findOne(
        { employeeNumber: { $exists: true } },
        { employeeNumber: 1 },
        { sort: { employeeNumber: -1 } }
      ).session(session);

      const nextNumber = lastEmployee
        ? parseInt(lastEmployee.employeeNumber.slice(3)) + 1
        : 1001;
      recordData.employeeNumber = `EMP${nextNumber}`;
    }

    // Handle probation period
    if (req.body.isOnProbation && req.body.probationDuration) {
      const { value, unit } = req.body.probationDuration;
      const startDate = new Date(recordData.changeDate);

      if (unit === "months") {
        startDate.setMonth(startDate.getMonth() + value);
      } else {
        startDate.setDate(startDate.getDate() + value);
      }

      recordData.probationEndDate = startDate;
    }

    // Handle contract dates
    if (req.body.contractStartDate) {
      recordData.contractStartDate = new Date(req.body.contractStartDate);

      if (req.body.contractDuration) {
        const endDate = new Date(recordData.contractStartDate);
        const { value, unit } = req.body.contractDuration;

        if (unit === "months") {
          endDate.setMonth(endDate.getMonth() + value);
        } else {
          endDate.setDate(endDate.getDate() + value);
        }

        recordData.contractEndDate = endDate;
      }
    }

    // Save the new record
    const newRecord = new EmployeeOfficialDetails(recordData);

    // Generate auto description
    newRecord.autoGeneratedDescription = await newRecord.generateDescription();

    // Deactivate previous record if exists
    if (currentRecord) {
      currentRecord.isActive = false;
      await currentRecord.save();
    }

    await newRecord.save();

    // Update employee's current status
    await Employee.findByIdAndUpdate(
      employeeId,
      {
        currentStatus: req.body.employmentStatus,
        currentDesignation: req.body.designation,
        currentDepartment: req.body.department,
        currentProject: req.body.project,
        reportingManager: req.body.reportingManager,
        employmentType: req.body.employmentType,
        employmentCategory: req.body.employmentCategory,
        $push: { employmentHistory: newRecord._id },
      },
      { new: true }
    );

    // Populate references for the response
    const populatedRecord = await EmployeeOfficialDetails.findById(
      newRecord._id
    ).populate("designation department project reportingManager");

    return sendSuccess(
      res,
      "Employment record created successfully",
      populatedRecord,
      201
    );
  } catch (error) {
    console.error("Error creating employment record:", error);
    return sendError(
      res,
      "Failed to create employment record",
      500,
      error.message
    );
  }
};

const getEmploymentTimeline = async (req, res) => {
  try {
    // Get employeeId from URL params or query params
    const employeeId = req.params.employeeId || req.query.employeeId;
    const {
      page = 1,
      limit = 20,
      sortBy = "date",
      sortOrder = "desc",
    } = req.query;

    if (!employeeId) {
      console.error("No employeeId provided in request");
      return sendError(res, "Employee ID is required", 400);
    }

    console.log("Looking up employee with ID:", employeeId);

    // Build query based on whether the ID is a valid ObjectId or a number
    let query;
    if (mongoose.Types.ObjectId.isValid(employeeId)) {
      // If it's a valid ObjectId, search by _id only
      console.log("Searching by _id");
      query = { _id: new mongoose.Types.ObjectId(employeeId) };
    } else if (!isNaN(employeeId)) {
      // If it's a number, search by employeeNumber only
      console.log("Searching by employeeNumber");
      query = { employeeNumber: Number(employeeId) };
    } else {
      // If neither, return error
      console.error("Invalid employee ID format");
      return sendError(res, "Invalid employee ID format", 400);
    }

    console.log("Employee query:", JSON.stringify(query, null, 2));

    // Find the employee
    let employee;
    try {
      employee = await Employee.findOne(query).lean();
      console.log("Employee query result:", employee ? "Found" : "Not found");
    } catch (dbError) {
      console.error("Database error when finding employee:", dbError);
      return sendError(res, "Error finding employee", 500, dbError.message);
    }

    if (!employee) {
      return sendError(res, "Employee not found", 404);
    }

    // 1. Get all official employment records with necessary population
    const employmentRecords = await EmployeeOfficialDetails.find({
      employee: employee._id,
    })
      .populate("designation", "title description level")
      .populate("department", "departmentName departmentHead departmentCode")
      .populate({
        path: "project",
        select: "name code manager startDate endDate",
        populate: {
          path: "manager",
          select: "employeeName email employeeNumber",
        },
      })
      .populate({
        path: "reportingManager",
        select: "employeeName email employeeNumber designation department",
        populate: [
          { path: "designation", select: "title level" },
          { path: "department", select: "departmentName departmentCode" },
        ],
      })
      .sort({ changeDate: -1 })
      .lean();

    // 2. Get all history entries with proper population
    let historyEntries = [];
    try {
      historyEntries = await EmployeeHistory.find({
        employee: employee._id,
        // Filter out system-generated events if needed
        // eventType: { $nin: ['SYSTEM_UPDATE', 'AUTO_GENERATED'] }
      })
        .populate("designation", "title level")
        .populate("department", "departmentName departmentCode")
        .populate("project", "name code")
        .populate("reportingManager", "employeeName employeeNumber")
        .sort({ effectiveDate: -1, createdAt: -1 })
        .lean();
    } catch (error) {
      console.error("Error fetching history entries:", error);
      // Don't fail the entire request if history fails
    }

    // // 3. Get all leave records (if available)
    // let leaveRecords = [];
    // try {
    //   // Assuming you have a Leave model
    //   // leaveRecords = await Leave.find({ employee: employee._id })
    //   //   .sort({ startDate: -1 })
    //   //   .lean();
    // } catch (error) {
    //   console.warn("Could not fetch leave records:", error.message);
    // }

    // 5. Combine all events into a single timeline with standardized format
    const timeline = [];

    // Process employment records (official changes)
    employmentRecords.forEach((record) => {
      const eventDate =
        record.changeDate || record.updatedAt || record.createdAt;
      const eventType = record.changeType || "EMPLOYMENT_UPDATE";
      const eventTitle = eventType
        .split("_")
        .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
        .join(" ");

      timeline.push({
        // Core event info
        id: record._id,
        type: "EMPLOYMENT",
        subType: eventType,
        date: eventDate,
        title: eventTitle,
        description:
          record.autoGeneratedDescription || generateChangeDescription(record),
        icon: getIconForEventType("EMPLOYMENT", eventType),

        // Detailed data
        data: {
          // Employment details
          employmentType: record.employmentType,
          employmentCategory: record.employmentCategory,
          employmentStatus: record.employmentStatus,

          // Position & Department
          designation: record.designation
            ? {
                id: record.designation._id,
                title: record.designation.title,
                level: record.designation.level,
              }
            : null,

          department: record.department
            ? {
                id: record.department._id,
                name: record.department.departmentName,
                code: record.department.departmentCode,
              }
            : null,

          // Project & Reporting
          project: record.project
            ? {
                id: record.project._id,
                name: record.project.name,
                code: record.project.code,
                manager: record.project.managerName,
              }
            : null,

          reportingManager: record.reportingManager
            ? {
                id: record.reportingManager._id,
                name: record.reportingManager.employeeName,
                employeeNumber: record.reportingManager.employeeNumber,
              }
            : null,

          // Contract & Dates
          contract: {
            startDate: record.contractStartDate,
            endDate: record.contractEndDate,
            noticePeriod: record.noticePeriod,
            isOnProbation: record.isOnProbation,
            probationPeriod: record.isOnProbation
              ? {
                  startDate: record.probationStartDate,
                  endDate: record.probationEndDate,
                  duration: record.probationDuration,
                }
              : null,
          },

          // Change tracking
          change: {
            type: record.changeType,
            date: record.changeDate,
            reason: record.changeReason,
            initiatedBy: record.createdBy,
          },

          // System fields
          isActive: record.isActive,
          createdAt: record.createdAt,
          updatedAt: record.updatedAt,
        },
      });
    });

    // Process history entries (manual entries, notes, etc.)
    historyEntries.forEach((entry) => {
      const eventDate = entry.effectiveDate || entry.createdAt;
      const eventType = entry.eventType || "HISTORY_ENTRY";
      const eventTitle = eventType
        .split("_")
        .map((word) => word.charAt(0) + word.slice(1).toLowerCase())
        .join(" ");

      timeline.push({
        id: entry._id,
        type: "HISTORY",
        subType: eventType,
        date: eventDate,
        title: eventTitle,
        description:
          entry.description ||
          entry.details?.description ||
          "No description available",
        icon: getIconForEventType("HISTORY", eventType),

        // Include all entry details in data
        data: {
          ...entry,
          // Denormalized fields for easier access
          designation: entry.designation
            ? {
                id: entry.designation._id,
                title: entry.designation.title,
                level: entry.designation.level,
              }
            : null,

          department: entry.department
            ? {
                id: entry.department._id,
                name: entry.department.departmentName,
                code: entry.department.departmentCode,
              }
            : null,

          project: entry.project
            ? {
                id: entry.project._id,
                name: entry.project.name,
                code: entry.project.code,
              }
            : null,

          // Include any additional details
          details: entry.details,
          previousDetails: entry.previousDetails,
        },
      });
    });

    // Process leave records (if available)
    leaveRecords.forEach((leave) => {
      const eventDate = leave.startDate || leave.createdAt;
      const eventType =
        leave.status === "APPROVED"
          ? "LEAVE_APPROVED"
          : leave.status === "REJECTED"
            ? "LEAVE_REJECTED"
            : "LEAVE_REQUESTED";

      timeline.push({
        id: leave._id,
        type: "LEAVE",
        subType: eventType,
        date: eventDate,
        title: `${leave.leaveType} Leave (${leave.status})`,
        description: `${leave.status.toLowerCase()} from ${formatDate(leave.startDate)} to ${formatDate(leave.endDate)}`,
        icon: getIconForEventType("LEAVE", eventType),

        data: {
          ...leave,
          duration:
            leave.duration ||
            moment(leave.endDate).diff(moment(leave.startDate), "days") + 1,
        },
      });
    });

    // Process training records (if available)
    trainingRecords.forEach((training) => {
      const eventDate = training.startDate || training.createdAt;
      const eventType =
        "TRAINING_" + (training.status || "ATTENDED").toUpperCase();

      timeline.push({
        id: training._id,
        type: "TRAINING",
        subType: eventType,
        date: eventDate,
        title: training.title || "Training Session",
        description: `${training.type || "Training"} from ${formatDate(training.startDate)} to ${formatDate(training.endDate)}`,
        icon: getIconForEventType("TRAINING", eventType),

        data: {
          ...training,
          duration:
            training.duration ||
            (training.startDate && training.endDate
              ? moment(training.endDate).diff(
                  moment(training.startDate),
                  "days"
                ) + 1
              : null),
        },
      });
    });

    // Sort all events by date (newest first by default)
    const sortOrderMultiplier = sortOrder === "asc" ? 1 : -1;
    timeline.sort((a, b) => {
      const dateA = new Date(a.date || 0);
      const dateB = new Date(b.date || 0);

      // If dates are equal, sort by creation date
      if (dateA.getTime() === dateB.getTime()) {
        const createdA = new Date(a.data?.createdAt || 0);
        const createdB = new Date(b.data?.createdAt || 0);
        return (createdB - createdA) * sortOrderMultiplier;
      }

      return (dateB - dateA) * sortOrderMultiplier;
    });

    // Apply pagination
    const pageNum = Math.max(1, parseInt(page) || 1);
    const limitNum = Math.max(1, Math.min(parseInt(limit) || 20, 100)); // Cap at 100 items per page

    const total = timeline.length;
    const totalPages = Math.ceil(total / limitNum);
    const currentPage = Math.min(pageNum, totalPages || 1);
    const startIndex = (currentPage - 1) * limitNum;
    const endIndex = Math.min(startIndex + limitNum, total);

    const paginatedTimeline = timeline.slice(startIndex, endIndex);

    // Generate summary by event types
    const summary = {
      totalEvents: total,
      byType: timeline.reduce((acc, event) => {
        acc[event.type] = (acc[event.type] || 0) + 1;
        return acc;
      }, {}),
      bySubType: timeline.reduce((acc, event) => {
        const subType = event.subType || "UNKNOWN";
        acc[subType] = (acc[subType] || 0) + 1;
        return acc;
      }, {}),
      employmentChanges: employmentRecords.length,
      historyEntries: historyEntries.length,
      leaveRecords: leaveRecords.length,
      trainingRecords: trainingRecords.length,
    };

    // Generate pagination links
    const baseUrl = `${req.protocol}://${req.get("host")}${req.baseUrl}${req.path}`;
    const queryParams = new URLSearchParams({
      ...req.query,
      page: undefined, // Will be set per link
    }).toString();

    const pagination = {
      currentPage,
      totalPages,
      totalItems: total,
      itemsPerPage: limitNum,
      hasNextPage: currentPage < totalPages,
      hasPreviousPage: currentPage > 1,
      nextPageUrl:
        currentPage < totalPages
          ? `${baseUrl}?${queryParams}${queryParams ? "&" : ""}page=${currentPage + 1}`
          : null,
      previousPageUrl:
        currentPage > 1
          ? `${baseUrl}?${queryParams}${queryParams ? "&" : ""}page=${currentPage - 1}`
          : null,
      firstPageUrl:
        total > 0
          ? `${baseUrl}?${queryParams}${queryParams ? "&" : ""}page=1`
          : null,
      lastPageUrl:
        total > 0
          ? `${baseUrl}?${queryParams}${queryParams ? "&" : ""}page=${totalPages}`
          : null,
    };

    // Format the response for frontend
    const response = {
      success: true,
      message: "Employee timeline retrieved successfully",
      data: {
        employee: {
          id: employee._id,
          employeeNumber: employee.employeeNumber,
          name: employee.employeeName,
          email: employee.email,
          status: employee.status,
        },
        timeline: paginatedTimeline,
        summary,
        pagination,
      },
      metadata: {
        generatedAt: new Date().toISOString(),
        version: "1.0.0",
      },
    };

    // Set cache headers (1 minute client-side cache)
    res.set("Cache-Control", "public, max-age=60");
    res.set("Last-Modified", new Date().toUTCString());

    return res.status(200).json(response);
  } catch (error) {
    console.error("Error in getEmploymentRecords:", error);
    return sendError(
      res,
      "Failed to fetch employee timeline",
      500,
      error.message
    );
  }
};

// Helper function to get appropriate icon for event type
function getIconForEventType(type, subType) {
  const icons = {
    EMPLOYMENT: {
      JOINED: "user-plus",
      PROMOTION: "arrow-up",
      TRANSFER: "exchange",
      CONTRACT_EXTENSION: "file-contract",
      RESIGNATION: "sign-out-alt",
      TERMINATION: "user-times",
      PROBATION_START: "hourglass-start",
      PROBATION_END: "hourglass-end",
      DEFAULT: "briefcase",
    },
    HISTORY: {
      PROFILE_UPDATE: "user-edit",
      DOCUMENT_UPLOAD: "file-upload",
      PERFORMANCE_REVIEW: "star",
      DEFAULT: "history",
    },
    LEAVE: "calendar",
    TRAINING: "graduation-cap",
    DEFAULT: "circle",
  };

  if (type === "EMPLOYMENT" && subType && icons.EMPLOYMENT[subType]) {
    return icons.EMPLOYMENT[subType];
  } else if (type === "HISTORY" && subType && icons.HISTORY[subType]) {
    return icons.HISTORY[subType];
  } else if (icons[type]) {
    return typeof icons[type] === "string" ? icons[type] : icons[type].DEFAULT;
  }

  return icons.DEFAULT;
}

const getCurrentEmploymentDetails = async (req, res) => {
  try {
    // Get employeeId from URL params or query params
    const employeeId = req.params.employeeId || req.query.employeeId;

    if (!employeeId) {
      console.error("No employeeId provided in request");
      return sendError(res, "Employee ID is required", 400);
    }

    console.log("Looking up employee with ID:", employeeId);

    // Build query based on whether the ID is a valid ObjectId or a number
    let query;
    if (mongoose.Types.ObjectId.isValid(employeeId)) {
      // If it's a valid ObjectId, search by _id only
      console.log("Searching by _id");
      query = { _id: new mongoose.Types.ObjectId(employeeId) };
    } else if (!isNaN(employeeId)) {
      // If it's a number, search by employeeNumber only
      console.log("Searching by employeeNumber");
      query = { employeeNumber: Number(employeeId) };
    } else {
      // If neither, return error
      console.error("Invalid employee ID format");
      return sendError(res, "Invalid employee ID format", 400);
    }

    console.log("Employee query:", JSON.stringify(query, null, 2));

    // Find the employee
    let employee;
    try {
      employee = await Employee.findOne(query).lean();
      console.log("Employee query result:", employee ? "Found" : "Not found");
    } catch (dbError) {
      console.error("Database error when finding employee:", dbError);
      return sendError(res, "Error finding employee", 500, dbError.message);
    }

    if (!employee) {
      console.error("No employee found with ID:", employeeId);
      return sendError(res, "Employee not found", 404);
    }

    console.log("Found employee:", {
      _id: employee._id,
      employeeNumber: employee.employeeNumber,
      name: employee.employeeName,
    });

    // Get current active employment record with necessary population
    let currentRecord;
    try {
      console.log("Looking up official details for employee:", employee._id);
      currentRecord = await EmployeeOfficialDetails.findOne({
        employee: employee._id,
        isActive: true,
      })
        .populate("designation", "title description")
        .populate({
          path: "department",
          select: "departmentName departmentHead departmentCode",
          populate: {
            path: "departmentHead",
            select: "employeeName email employeeNumber designation",
            populate: {
              path: "designation",
              select: "title",
            },
          },
        })
        .populate("project", "name managerName code startDate endDate")
        .populate({
          path: "reportingManager",
          select: "employeeName email employeeNumber designation department",
          populate: [
            { path: "designation", select: "title" },
            { path: "department", select: "departmentName" },
          ],
        })
        .sort({ changeDate: -1 })
        .lean();

      console.log("Official details found:", currentRecord ? "Yes" : "No");
    } catch (detailsError) {
      console.error("Error fetching official details:", detailsError);
      return sendError(
        res,
        "Error fetching employment details",
        500,
        detailsError.message
      );
    }

    if (!currentRecord) {
      return sendSuccess(res, "No active employment record found", {});
    }

    // Get history entries with populated user names
    const historyEntries = await EmployeeHistory.find({
      employee: employee._id,
    })
      .sort({ createdAt: -1 })
      .populate([
        {
          path: "createdBy",
          model: "User",
          select: "name",
        },
        {
          path: "updatedBy",
          model: "User",
          select: "name",
        },
      ]);

    // Format the response to include all fields from schema
    const response = {
      // Core Identification
      id: currentRecord._id,
      employeeId: currentRecord.employee,
      employeeNumber: employee.employeeNumber,
      employeeName: employee.employeeName,

      // Employment Details
      employmentStatus: currentRecord.employmentStatus,
      employmentType: currentRecord.employmentType,
      employmentCategory: currentRecord.employmentCategory,
      dateOfJoining: currentRecord.dateOfJoining,
      dateOfConfirmation: currentRecord.dateOfConfirmation,
      dateOfExit: currentRecord.dateOfExit,
      exitReason: currentRecord.exitReason,
      exitRemarks: currentRecord.exitRemarks,

      // History
      history: historyEntries.map((entry) => ({
        _id: entry._id,
        effectiveDate: entry.effectiveDate,
        updatedAt: entry.updatedAt,
        createdBy: {
          _id: entry.createdBy._id,
          name: entry.createdBy.name || "System",
        },
        updatedBy: entry.updatedBy
          ? {
              _id: entry.updatedBy._id,
              name: entry.updatedBy.name || "System",
            }
          : null,
        notes: entry.notes,
        remarks: entry.remarks,
      })),

      // Position & Department
      designation: currentRecord.designation
        ? {
            id: currentRecord.designation._id,
            title: currentRecord.designation.title,
            description: currentRecord.designation.description,
            level: currentRecord.designation.level,
          }
        : null,

      department: currentRecord.department
        ? {
            id: currentRecord.department._id,
            name: currentRecord.department.departmentName,
            code: currentRecord.department.departmentCode,
            head: currentRecord.department.departmentHead
              ? {
                  id: currentRecord.department.departmentHead._id,
                  name: currentRecord.department.departmentHead.employeeName,
                  email: currentRecord.department.departmentHead.email,
                  employeeNumber:
                    currentRecord.department.departmentHead.employeeNumber,
                  designation:
                    currentRecord.department.departmentHead.designation?.title,
                }
              : null,
          }
        : null,

      // Project & Reporting
      project: currentRecord.project
        ? {
            id: currentRecord.project._id,
            name: currentRecord.project.name,
            code: currentRecord.project.code,
            manager:
              currentRecord.project.managerName ||
              currentRecord.project.manager?.employeeName,
            startDate: currentRecord.project.startDate,
            endDate: currentRecord.project.endDate,
          }
        : null,

      reportingManager: currentRecord.reportingManager
        ? {
            id: currentRecord.reportingManager._id,
            name: currentRecord.reportingManager.employeeName,
            email: currentRecord.reportingManager.email,
            employeeNumber: currentRecord.reportingManager.employeeNumber,
            designation: currentRecord.reportingManager.designation?.title,
            department:
              currentRecord.reportingManager.department?.departmentName,
          }
        : null,

      // Contract & Probation
      contract: {
        startDate: currentRecord.contractStartDate,
        endDate: currentRecord.contractEndDate,
        duration: currentRecord.contractDuration,
        noticePeriod: currentRecord.noticePeriod || {
          value: 30,
          unit: "days",
          description: "Standard 30-day notice period",
        },
        isOnProbation: currentRecord.isOnProbation || false,
        probationPeriod: currentRecord.isOnProbation
          ? {
              startDate: currentRecord.probationStartDate,
              endDate: currentRecord.probationEndDate,
              duration: currentRecord.probationDuration,
              remainingDays: currentRecord.probationEndDate
                ? Math.max(
                    0,
                    moment(currentRecord.probationEndDate).diff(
                      moment(),
                      "days"
                    )
                  )
                : null,
            }
          : null,
      },

      // Compensation
      salary: currentRecord.salary
        ? {
            basic: currentRecord.salary.basic || 0,
            allowances: currentRecord.salary.allowances || [],
            deductions: currentRecord.salary.deductions || [],
            paymentFrequency:
              currentRecord.salary.paymentFrequency || "monthly",
            currency: currentRecord.salary.currency || "NPR",
            bankDetails: currentRecord.salary.bankDetails || {},
            taxDetails: currentRecord.salary.taxDetails || {},
          }
        : null,

      // Change Tracking
      change: {
        type: currentRecord.changeType,
        date: currentRecord.changeDate,
        reason: currentRecord.changeReason,
        description:
          currentRecord.autoGeneratedDescription ||
          generateChangeDescription(currentRecord),
        initiatedBy: currentRecord.createdBy,
      },

      // System Fields
      isActive: currentRecord.isActive,
      createdAt: currentRecord.createdAt,
      updatedAt: currentRecord.updatedAt,
      createdBy: {
        _id: currentRecord.createdBy,
        name: currentRecord.createdBy
          ? (await User.findById(currentRecord.createdBy)).name
          : "System",
      },
      updatedBy: {
        _id: currentRecord.updatedBy,
        name: currentRecord.updatedBy
          ? (await User.findById(currentRecord.updatedBy)).name
          : "System",
      },
    };

    // Format the response for frontend
    const formattedResponse = {
      success: true,
      message: "Current employment details retrieved successfully",
      data: response,
    };

    return res.status(200).json(formattedResponse);
  } catch (error) {
    console.error("=== ERROR in getCurrentEmploymentDetails ===");
    console.error("Error details:", {
      timestamp: new Date().toISOString(),
      error: {
        name: error.name,
        message: error.message,
        stack: error.stack,
      },
      request: {
        method: req.method,
        url: req.originalUrl,
        params: req.params,
        query: req.query,
        body: req.body,
      },
      employeeId: employeeId,
      mongooseState: {
        readyState: mongoose.connection.readyState,
        models: Object.keys(mongoose.connection.models),
        collections: Object.keys(mongoose.connection.collections),
      },
    });

    // More specific error handling
    if (error.name === "CastError") {
      return sendError(res, "Invalid ID format", 400, error.message);
    } else if (error.name === "MongoNetworkError") {
      return sendError(
        res,
        "Database connection error",
        503,
        "Service temporarily unavailable"
      );
    } else if (error.name === "ValidationError") {
      return sendError(res, "Validation error", 400, error.message);
    } else if (error.name === "MongoError") {
      return sendError(res, "Database error", 500, error.message);
    }

    return sendError(
      res,
      "An unexpected error occurred while processing your request",
      500,
      error.message
    );
  } finally {
    console.log("=== END getCurrentEmploymentDetails ===\n");
  }
};

/**
 * Update an employment record
 */
const updateEmploymentRecord = async (req, res) => {
  try {
    const { recordId } = req.params;
    const userId = req.user?._id;

    // Find the record to update
    const record = await EmployeeOfficialDetails.findById(recordId);

    if (!record) {
      return sendError(res, "Employment record not found", 404);
    }

    // Only allow updates to current record or if no future records exist
    if (record.isActive === false) {
      const hasNewerRecords = await EmployeeOfficialDetails.exists({
        employee: record.employee,
        changeDate: { $gt: record.changeDate },
      });

      if (hasNewerRecords) {
        return sendError(
          res,
          "Cannot update historical records with future records existing"
        );
      }
    }

    // Update record fields
    const updateData = { ...req.body, updatedBy: userId };

    // Handle special fields
    if (updateData.contractStartDate) {
      updateData.contractStartDate = new Date(updateData.contractStartDate);
    }

    if (updateData.contractEndDate) {
      updateData.contractEndDate = new Date(updateData.contractEndDate);
    }

    if (updateData.probationEndDate) {
      updateData.probationEndDate = new Date(updateData.probationEndDate);
    }

    // Update the record
    Object.assign(record, updateData);

    // Create history entry
    const historyEntry = new EmployeeHistory({
      employee: record.employee,
      eventType: "EMPLOYMENT_UPDATED",
      details: {
        ...updateData,
      },
      initiatedBy: userId,
      effectiveDate: new Date(),
      notes: "Employment record updated",
      remarks: `Updated employment record: ${Object.keys(updateData).join(", ")}`,
      status: "completed",
      metadata: {
        createdBy: userId,
        createdAt: new Date(),
      },
    });

    await historyEntry.save();

    // Regenerate description if relevant fields changed
    const descriptionSensitiveFields = [
      "changeType",
      "designation",
      "department",
      "project",
      "projectRole",
      "employmentType",
      "employmentCategory",
      "contractStartDate",
      "contractEndDate",
      "isOnProbation",
      "probationEndDate",
    ];

    if (descriptionSensitiveFields.some((field) => field in updateData)) {
      record.autoGeneratedDescription = await record.generateDescription();
    }

    await record.save();

    // If this is the current record, update employee's current status
    if (record.isActive) {
      await Employee.findByIdAndUpdate(record.employee, {
        currentStatus: record.employmentStatus,
        currentDesignation: record.designation,
        currentDepartment: record.department,
        currentProject: record.project,
        reportingManager: record.reportingManager,
        employmentType: record.employmentType,
        employmentCategory: record.employmentCategory,
      });
    }

    // Populate references for the response
    const populatedRecord = await EmployeeOfficialDetails.findById(
      record._id
    ).populate([
      {
        path: "designation",
        select: "title",
      },
      {
        path: "department",
        select: "name",
      },
      {
        path: "project",
        select: "name",
      },
      {
        path: "reportingManager",
        select: "name",
      },
      {
        path: "createdBy",
        model: "User",
        select: "name",
      },
    ]);

    return sendSuccess(
      res,
      "Employment record updated successfully",
      populatedRecord
    );
  } catch (error) {
    console.error("Error updating employment record:", error);
    return sendError(
      res,
      "Failed to update employment record",
      500,
      error.message
    );
  }
};

/**
 * Delete an employment record (soft delete)
 */
const deleteEmploymentRecord = async (req, res) => {
  try {
    const { recordId } = req.params;

    // Find the record to delete
    const record = await EmployeeOfficialDetails.findById(recordId);

    if (!record) {
      return sendError(res, "Employment record not found", 404);
    }

    // Prevent deletion if it's the only record
    const recordCount = await EmployeeOfficialDetails.countDocuments({
      employee: record.employee,
    });

    if (recordCount <= 1) {
      return sendError(res, "Cannot delete the only employment record");
    }

    // If it's the current record, activate the previous one
    if (record.isActive) {
      const previousRecord = await EmployeeOfficialDetails.findOne({
        employee: record.employee,
        _id: { $ne: record._id },
        changeDate: { $lte: record.changeDate },
      }).sort({ changeDate: -1 });

      if (previousRecord) {
        previousRecord.isActive = true;
        await previousRecord.save();

        // Update employee's current status
        await Employee.findByIdAndUpdate(record.employee, {
          currentStatus: previousRecord.employmentStatus,
          currentDesignation: previousRecord.designation,
          currentDepartment: previousRecord.department,
          currentProject: previousRecord.project,
          reportingManager: previousRecord.reportingManager,
          employmentType: previousRecord.employmentType,
          employmentCategory: previousRecord.employmentCategory,
        });
      }
    }

    // Soft delete the record
    await EmployeeOfficialDetails.findByIdAndUpdate(recordId, {
      isActive: false,
      deletedAt: new Date(),
    });

    return sendSuccess(res, "Employment record deleted successfully");
  } catch (error) {
    console.error("Error deleting employment record:", error);
    return sendError(
      res,
      "Failed to delete employment record",
      500,
      error.message
    );
  }
};

// Helper function to generate change description
function generateChangeDescription(record) {
  const formatDate = (date) =>
    date ? moment(date).format("MMM D, YYYY") : "present";

  const projectName = record.project?.name || "-s";
  const designation = record.designation?.title || "employee";
  const startDate = formatDate(record.contractStartDate);
  const endDate = formatDate(record.contractEndDate);
  const employmentType = record.employmentType?.toLowerCase() || "";
  const employmentCategory = record.employmentCategory?.toLowerCase() || "";

  switch (record.changeType) {
    case "JOINED":
      if (employmentType === "intern") {
        return `Joined the ${projectName} project as an intern from ${startDate} to ${endDate}`;
      }
      if (record.isOnProbation) {
        return `Joined the ${projectName} project as a ${designation} on probation period from ${startDate} to ${endDate}`;
      }
      return `Joined the ${projectName} project as a ${employmentCategory}, ${employmentType} ${designation} from ${startDate} to ${endDate}`;

    case "CONTRACT_EXTENSION":
      return `Contract extended as a ${employmentCategory}, ${employmentType} ${designation} from ${startDate} to ${endDate}`;

    case "PROMOTION":
      return `Promoted to the position of ${designation} from ${startDate} to ${endDate}`;

    case "REGULARIZATION":
      return `Service regularized in the position of ${designation} from ${startDate}`;

    case "TRANSFER":
      return `Transferred to ${record.department?.departmentName || "another department"} as ${designation} from ${startDate}`;

    case "RESIGNATION":
      return `Resignation submitted on ${formatDate(record.changeDate)}`;

    case "TERMINATION":
      return `Termination effective ${formatDate(record.changeDate)}`;

    case "REJOINED":
      return `Rejoined the company as ${designation} on ${startDate}`;

    default:
      return record.remarks || "No description available";
  }
}

const createNotification = async (data) => {
  console.log("Notification would be created:", data);
  return { success: true };
};

// Create a simple history entry without updating employee document
const createSimpleHistoryEntry = async (req, res) => {
  try {
    const { employeeId, eventType, details, notes, remarks } = req.body;
    const userId = req.user?._id;

    if (!employeeId || !eventType) {
      return sendError(res, "Employee ID and event type are required", 400);
    }

    // Create history entry
    const historyEntry = new EmployeeHistory({
      employee: employeeId,
      eventType,
      details: details || {},
      initiatedBy: userId,
      effectiveDate: new Date(),
      notes: notes || "System generated history entry",
      remarks: remarks || "History entry created",
      status: "completed",
      metadata: {
        createdBy: userId,
        createdAt: new Date(),
      },
    });

    await historyEntry.save();

    return sendSuccess(res, "History entry created successfully", historyEntry);
  } catch (error) {
    console.error("Error creating history entry:", error);
    return sendError(res, "Failed to create history entry", 500, error.message);
  }
};

// Define NotificationType locally since the module is missing
const NotificationType = {
  EMPLOYMENT_UPDATE: "employment_update",
  // Add other notification types as needed
};

// Helper function to create history entry with comprehensive tracking
const createHistoryEntry = async ({
  employeeId,
  eventType,
  details = {},
  initiatedBy,
  effectiveDate = new Date(),
  endDate = null,
  status = "completed",
  metadata = {},
}) => {
  try {
    // Format dates in Nepali BS
    const effectiveDateObj = new Date(effectiveDate);
    const endDateObj = endDate ? new Date(endDate) : null;

    const nepaliEffectiveDate = changeToNepaliDate(effectiveDateObj);
    const nepaliEndDate = endDateObj ? changeToNepaliDate(endDateObj) : null;

    // Create history entry
    const historyEntry = new EmployeeHistory({
      employee: employeeId,
      eventType,
      details,
      initiatedBy,
      effectiveDate: effectiveDateObj,
      endDate: endDateObj,
      status,
      metadata,
      // Add searchable fields
      searchableEffectiveDate: formatDateYYYYMMDD(effectiveDateObj),
      searchableEndDate: endDate ? formatDateYYYYMMDD(endDateObj) : null,
    });

    await historyEntry.save();

    // Update employee's history reference
    await Employee.findByIdAndUpdate(
      employeeId,
      { $push: { employmentHistory: historyEntry._id } },
      { new: true }
    );

    return historyEntry;
  } catch (error) {
    console.error("Error creating history entry:", error);
    throw error;
  }
};

// Map change type to event type with additional context
const mapChangeTypeToEventType = (changeType, context = {}) => {
  const map = {
    [ChangeType.JOINED]: EventType.JOINED,
    [ChangeType.CONTRACT_EXTENSION]: EventType.CONTRACT_EXTENDED,
    [ChangeType.PROMOTION]: EventType.PROMOTION,
    [ChangeType.TRANSFER]: EventType.TRANSFER,
    [ChangeType.RESIGNATION]: EventType.RESIGNED,
    [ChangeType.TERMINATION]: EventType.TERMINATED,
    [ChangeType.RETIREMENT]: EventType.RETIREMENT,
    [ChangeType.REHIRE]: EventType.REJOINED,
    [ChangeType.PROBATION_CONFIRMATION]: EventType.PROBATION_COMPLETED,
    [ChangeType.PROBATION_EXTENSION]: EventType.PROBATION_EXTENDED,
    [ChangeType.DEPARTMENT_CHANGE]: EventType.DEPARTMENT_CHANGED,
    [ChangeType.DESIGNATION_CHANGE]: EventType.DESIGNATION_CHANGED,
    [ChangeType.REPORTING_MANAGER_CHANGE]: EventType.REPORTING_MANAGER_CHANGED,
    [ChangeType.SALARY_REVISION]: EventType.SALARY_REVISION,
    [ChangeType.EMPLOYMENT_TYPE_CHANGE]: EventType.EMPLOYMENT_TYPE_CHANGED,
    [ChangeType.EMPLOYMENT_STATUS_CHANGE]: EventType.EMPLOYMENT_STATUS_CHANGED,
    [ChangeType.NOTICE_PERIOD]: EventType.NOTICE_PERIOD,
    [ChangeType.EXIT_INTERVIEW]: EventType.EXIT_INTERVIEW,
    [ChangeType.FULL_AND_FINAL_SETTLEMENT]: EventType.FULL_AND_FINAL_SETTLEMENT,
    [ChangeType.OTHER]: EventType.OTHER,
  };

  return map[changeType] || EventType.OTHER;
};

// Validate employment data against business rules
const validateEmploymentData = async (data, isUpdate = false) => {
  const errors = [];

  // Check required fields
  if (!data.employeeId) {
    errors.push("Employee ID is required");
  }

  if (!data.effectiveDate) {
    errors.push("Effective date is required");
  }

  // Validate dates
  if (
    data.effectiveDate &&
    data.endDate &&
    new Date(data.effectiveDate) > new Date(data.endDate)
  ) {
    errors.push("Effective date cannot be after end date");
  }

  // Check if employee exists
  const employee = await Employee.findById(data.employeeId);
  if (!employee) {
    errors.push("Employee not found");
  }

  // Validate department
  if (data.departmentId) {
    const department = await Department.findById(data.departmentId);
    if (!department) {
      errors.push("Department not found");
    }
  }

  // Validate designation
  if (data.designationId) {
    const designation = await Designation.findById(data.designationId);
    if (!designation) {
      errors.push("Designation not found");
    }
  }

  // Validate reporting manager
  if (data.reportingManagerId) {
    const manager = await Employee.findById(data.reportingManagerId);
    if (!manager) {
      errors.push("Reporting manager not found");
    }
  }

  // Check for overlapping employment periods if not an update
  if (!isUpdate && data.employeeId && data.effectiveDate) {
    const existing = await EmployeeOfficialDetails.findOne({
      employee: data.employeeId,
      $or: [
        {
          effectiveDate: { $lte: data.endDate || "9999-12-31" },
          endDate: { $gte: data.effectiveDate },
        },
        {
          effectiveDate: { $lte: data.endDate || "9999-12-31" },
          endDate: null,
        },
      ],
    });

    if (existing) {
      errors.push(
        "Employee already has an active employment record for this period"
      );
    }
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
};

module.exports = {
  createEmploymentRecord,
  getEmploymentTimeline,
  getCurrentEmploymentDetails,
  updateEmploymentRecord,
  deleteEmploymentRecord,
  getIconForEventType,
  generateChangeDescription,
  createHistoryEntry,
  mapChangeTypeToEventType,
  validateEmploymentData,
  validateEmploymentTransition,
  getCurrentOfficialDetails,
  createNotification,
  createSimpleHistoryEntry,
};
