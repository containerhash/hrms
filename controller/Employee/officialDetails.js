const mongoose = require("mongoose");
const { Employee } = require("../../model/Employee/Employee");
const {
  EmployeeHistoryModel,
} = require("../../model/Employee/EmployeeHistory");
const DesignationModel = require("../../model/Designation/Designation");
const {
  validateDesignationLevel,
  validateAndCleanDesignationLevel,
} = require("../../Utils/designationValidation");
const Logger = require("../../../logger")("OfficialDetails");

// Add or update official detail
const updateOfficialDetail = async (req, res) => {
  console.log("=== UPDATE OFFICIAL DETAIL REQUEST ===");
  console.log("Headers:", JSON.stringify(req.headers, null, 2));
  console.log("Params:", req.params);
  console.log("Body:", JSON.stringify(req.body, null, 2));
  console.log("User:", req.user);

  const { id } = req.params;
  const userId = req.user?._id || "";

  console.log("Processing update for employee ID:", id);
  console.log("User ID:", userId);

  try {
    // Parse and validate dates
    const updateData = { ...req.body };

    // Convert date strings to Date objects
    if (updateData.contractStartDate?.adDate) {
      updateData.contractStartDate = new Date(
        updateData.contractStartDate.adDate
      );
      if (isNaN(updateData.contractStartDate.getTime())) {
        throw new Error("Invalid contract start date");
      }
    }

    if (updateData.contractEndDate?.adDate) {
      updateData.contractEndDate = new Date(updateData.contractEndDate.adDate);
      if (isNaN(updateData.contractEndDate.getTime())) {
        throw new Error("Invalid contract end date");
      }
    }

    // Handle both MongoDB _id and employeeNumber
    const isMongoId = /^[0-9a-fA-F]{24}$/.test(id);
    const query = isMongoId
      ? { _id: id }
      : {
          $or: [
            { employeeNumber: Number(id) },
            { employeeNumber: id.toString() },
          ],
        };

    // Find employee by either _id or employeeNumber
    const employee = await Employee.findOne(query);
    if (!employee) {
      const errorMsg = `Employee not found with query: ${JSON.stringify(query)}`;
      Logger.printError(errorMsg);
      return res.status(404).json({
        success: false,
        message: "Employee not found",
        ...(process.env.NODE_ENV === "development" && {
          query,
          error: errorMsg,
        }),
      });
    }

    // Validate required fields
    const requiredFields = [
      "employmentCategory",
      "employmentType",
      "contractStartDate",
      "designation",
      "remarks",
      "project", // Make project a required field
    ];
    const missingFields = requiredFields.filter((field) => !req.body[field]);

    if (missingFields.length > 0) {
      return res.status(400).json({
        success: false,
        message: `Missing required fields: ${missingFields.join(", ")}`,
      });
    }

    // Validate and normalize enum values
    const validCategories = ["full_time", "part_time"];
    const validTypes = ["temporary", "contract", "regularized"];
    const validRemarks = ["joined", "contract_extended", "promotion", "other"];

    // Ensure values match the exact enum
    const normalizedCategory = validCategories.includes(
      req.body.employmentCategory.toLowerCase()
    )
      ? req.body.employmentCategory.toLowerCase()
      : "full_time";

    const normalizedType = validTypes.includes(
      req.body.employmentType.toLowerCase()
    )
      ? req.body.employmentType.toLowerCase()
      : "temporary";

    const normalizedRemarks = validRemarks.includes(
      req.body.remarks.toLowerCase()
    )
      ? req.body.remarks.toLowerCase()
      : "other";

    // Use createdBy directly from payload
    const createdBy = {
      _id: req.body.createdBy,
      name: "System User",
    };

    try {
      const User = require("../../model/Users/userModals");
      const user = await User.findById(req.body.createdBy)
        .select("userName")
        .lean();

      if (user && user.userName) {
        createdBy.name = user.userName;
      }
    } catch (error) {
      console.error("Error fetching user details:", error);
    }

    const designationLevel = req.body.designationLevel;
    const updateFields = {};

    try {
      // Get designation title for history
      const designationDoc = await mongoose
        .model("Designation")
        .findById(req.body.designation)
        .select("title");
      const designationTitle = designationDoc
        ? designationDoc.title
        : "Unknown Designation";

      // Create history entry in legacy format
      const historyEntry = new EmployeeHistoryModel({
        employee: employee._id,
        event: "designation_changed", // Use new 'event' field instead of 'eventType'
        employeeStatus: "working", // Default status
        createdBy: createdBy,
        note: req.body.notes || "Official details updated",
        remarks: `Official details updated: ${Object.entries({
          employmentCategory: normalizedCategory,
          employmentType: normalizedType,
          contractStartDate: req.body.contractStartDate,
          contractEndDate:
            normalizedType === "contract" ? req.body.contractEndDate : null,
          designation: designationTitle, // Store designation title directly
        })
          .map(([key, value]) => `${key}: ${value}`)
          .join(", ")}`,
        actionBy: createdBy,
      });

      if (req.body.designation) {
        const DesignationModel = require("../../model/Designation/Designation");

        // Get the new designation
        const newDesignation = await DesignationModel.findById(
          req.body.designation
        );
        if (!newDesignation) {
          return res.status(400).json({
            success: false,
            message: "Designation not found",
          });
        }

        // Validate designation level before processing (using pre-fetched designation for performance)
        const levelValidation = await validateAndCleanDesignationLevel(
          req.body.designation,
          designationLevel,
          newDesignation
        );
        if (!levelValidation.isValid) {
          return res.status(400).json({
            success: false,
            message: levelValidation.error,
          });
        }

        // Use the cleaned level
        const cleanedLevel = levelValidation.cleanedLevel;

        // Get old designation and level for history/cleanup
        const oldDesignationId = employee.designation;
        const oldLevel = employee.designationLevel;

        // Unassign old level/designation if it changed
        if (oldDesignationId) {
          const oldDesignationDoc =
            await DesignationModel.findById(oldDesignationId);
          if (oldDesignationDoc) {
            const othersWithSameRole = await Employee.countDocuments({
              _id: { $ne: employee._id },
              designation: oldDesignationId,
              ...(oldDesignationDoc.type === "multi"
                ? { designationLevel: oldLevel }
                : {}),
            });

            if (othersWithSameRole === 0) {
              if (oldDesignationDoc.type === "multi" && oldLevel) {
                await DesignationModel.updateOne(
                  { _id: oldDesignationId, "levels.level": oldLevel },
                  { $set: { "levels.$.isAssigned": false } }
                );
              } else if (oldDesignationDoc.type === "single") {
                await DesignationModel.updateOne(
                  { _id: oldDesignationId },
                  { $set: { isAssigned: false } }
                );
              }
            }
          }
        }

        // Assign new level/designation
        if (newDesignation.type === "multi") {
          await DesignationModel.updateOne(
            { _id: req.body.designation, "levels.level": cleanedLevel },
            { $set: { "levels.$.isAssigned": true } }
          );
        } else {
          await DesignationModel.updateOne(
            { _id: req.body.designation },
            { $set: { isAssigned: true } }
          );
        }
        updateFields.designationLevel = cleanedLevel;
        updateFields.designation = req.body.designation;
      }

      // Update other fields
      updateFields.employmentCategory = normalizedCategory;
      updateFields.employmentType = normalizedType;
      updateFields.contractStartDate = new Date(req.body.contractStartDate);
      updateFields.project = req.body.project;
      updateFields.remarks = normalizedRemarks;

      // Only include contractEndDate if employment type is contract and endDate is provided
      if (normalizedType === "contract") {
        if (req.body.contractEndDate) {
          updateFields.contractEndDate = new Date(req.body.contractEndDate);
        } else if (employee.contractEndDate) {
          // Keep existing contractEndDate if no new one provided
          updateFields.contractEndDate = employee.contractEndDate;
        }
      } else {
        updateFields.contractEndDate = null;
      }

      // Update the employee document
      Object.assign(employee, updateFields);

      // Add history entry reference
      if (!employee.officialDetailsHistory) {
        employee.officialDetailsHistory = [];
      }
      employee.officialDetailsHistory.unshift(historyEntry._id);

      // Save the document to trigger validations
      const updatedEmployee = await employee.save();

      console.log("Employee updated successfully:", updatedEmployee._id);

      // Return success response
      return res.status(200).json({
        success: true,
        message: "Official details updated successfully",
        data: {
          ...updatedEmployee.toObject(),
          history: undefined, // Remove the full history from response
        },
        historyEntry: {
          _id: historyEntry._id,
          event: historyEntry.event,
          effectiveDate: historyEntry.effectiveDate,
          actionByName: historyEntry.actionByName,
        },
      });
    } catch (error) {
      console.error("Error updating official details:", error);

      // More detailed error logging
      if (error.name === "ValidationError") {
        console.error(
          "Validation errors:",
          JSON.stringify(error.errors, null, 2)
        );
        return res.status(400).json({
          message: "Validation error",
          errors: error.errors,
        });
      }

      if (error.name === "CastError") {
        console.error("Cast error details:", {
          path: error.path,
          value: error.value,
          kind: error.kind,
        });
        return res.status(400).json({
          message: `Invalid ${error.path}: ${error.value}`,
          field: error.path,
          value: error.value,
        });
      }

      res.status(500).json({
        message: "Error updating official details",
        error:
          process.env.NODE_ENV === "development"
            ? error.message
            : "Internal server error",
      });
    }
  } catch (error) {
    // Log the error with stack trace in development
    const errorDetails = {
      message: error.message,
      stack: error.stack,
    };
    console.error("Unexpected error:", errorDetails);

    res.status(500).json({
      message: "Internal server error",
      error: process.env.NODE_ENV === "development" ? errorDetails : undefined,
    });
  }
};

// Get official details (current + official history only)
const getOfficialDetails = async (req, res) => {
  const { id } = req.params;

  try {
    // Check if the ID is a valid MongoDB ObjectId
    const isMongoId = /^[0-9a-fA-F]{24}$/.test(id);

    // Handle both string and number employeeNumbers
    const query = isMongoId
      ? { _id: id }
      : {
          $or: [
            { employeeNumber: Number(id) },
            { employeeNumber: id.toString() },
          ],
        };

    // First check if the employee exists and has a project ID
    const employeeWithProject = await Employee.findOne(query).select(
      "employeeNumber project"
    );

    // If project exists, try to find it
    if (employeeWithProject?.project) {
      const project = await mongoose
        .model("Project")
        .findById(employeeWithProject.project)
        .select("name")
        .lean();
    }

    // Get the employee with populated data
    const employee = await Employee.findOne(query)
      .select(
        "employeeNumber employeeName employmentCategory employmentType contractStartDate contractEndDate designation designationLevel project officialDetailsHistory"
      )
      .populate({
        path: "designation",
        select: "title type maxLevels levels",
        options: { lean: true },
      })
      .populate({
        path: "project",
        select: "name",
        options: { lean: true },
      })
      .lean();

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
      });
    }

    // Get the full history with populated data
    const historyEntries = await EmployeeHistoryModel.find({
      _id: { $in: employee.officialDetailsHistory || [] },
      event: "official_details_updated",
    })
      .sort({ effectiveDate: -1, createdAt: -1 })
      .populate({
        path: "actionBy",
        model: "Employee",
        select: "employeeName firstName lastName",
      })
      .populate({
        path: "designation",
        select: "title type maxLevels levels",
      })
      .lean();

    // Format the response with history
    const formattedHistory = historyEntries.map((entry) => {
      // Get the actual remarks text, falling back to a default if needed
      const remarks = entry.remarks || "Official details updated";

      // Format admin name from available fields
      const adminName =
        entry.actionByName ||
        (entry.actionBy?.firstName && entry.actionBy?.lastName
          ? `${entry.actionBy.firstName} ${entry.actionBy.lastName}`.trim()
          : entry.actionBy?.employeeName || "System");

      return {
        _id: entry._id,
        effectiveDate: entry.effectiveDate || entry.createdAt,
        updatedAt: entry.updatedAt,
        createdBy: {
          _id: entry.actionBy,
          name: adminName,
        },
        notes: entry.note,
        remarks: remarks,
      };
    });

    // Sort history by effectiveDate (newest first)
    const sortedHistory = [...formattedHistory].sort(
      (a, b) => new Date(b.effectiveDate) - new Date(a.effectiveDate)
    );

    // Format the response
    const response = {
      success: true,
      data: {
        current: {
          employeeNumber: employee.employeeNumber,
          employeeName: employee.employeeName,
          employeeStatus: employee.employeeStatus || "working",
          employmentCategory: employee.employmentCategory,
          employmentType: employee.employmentType,
          contractStartDate: employee.contractStartDate,
          contractEndDate: employee.contractEndDate,
          designation: employee.designation,
          designationLevel: employee.designationLevel,
          project: employee.project,
          status: employee.status || "working",
          remarks: employee.remarks,
        },
        history: sortedHistory,
      },
    };

    return res.status(200).json(response);
  } catch (error) {
    const errorMsg = `Error in getOfficialDetails: ${error.message}`;
    Logger.printError(errorMsg);
    if (process.env.NODE_ENV !== "production") {
      console.error("Detailed error:", error);
    }
    res.status(500).json({
      success: false,
      message: "Failed to fetch official details",
      ...(process.env.NODE_ENV === "development" && {
        error: errorMsg,
        stack: error.stack,
      }),
    });
  }
};

// Get complete employee history (including official details changes)

const addEmployeeHistory = async (req, res) => {
  const { id } = req.params;
  const {
    eventType,
    note,
    remarks,
    effectiveDate = new Date(),
    designation,
    project,
    terminationDate,
    terminationReason,
    employeeStatus = "working",
    ...otherFields
  } = req.body;

  // Validate required fields based on event type
  if (!eventType) {
    return res.status(400).json({
      success: false,
      message: "Event type is required",
    });
  }

  // Additional validation for termination
  if (eventType === "terminated" && (!terminationDate || !terminationReason)) {
    return res.status(400).json({
      success: false,
      message:
        "Termination date and reason are required for termination events",
    });
  }

  try {
    // Check if the ID is a valid MongoDB ObjectId
    const isMongoId = /^[0-9a-fA-F]{24}$/.test(id);

    // Find the employee
    const employee = isMongoId
      ? await Employee.findById(id)
      : await Employee.findOne({ employeeNumber: id });

    if (!employee) {
      return res.status(404).json({
        success: false,
        message: `No employee found with ID: ${id}`,
      });
    }

    // Get admin name from request
    const adminName = req.user?.name || req.user?.employeeName || "";

    // Ensure we have a valid user ID for actionBy
    const actionById = req.user?._id || new mongoose.Types.ObjectId();

    // Create the history entry with enhanced fields
    const historyData = {
      employee: employee._id,
      event: eventType,
      note,
      remarks,
      effectiveDate: new Date(effectiveDate),
      actionBy: actionById,
      actionByName: adminName || "System",
      employeeStatus,
      ipAddress: req.ip,
    };

    // Add optional fields if they exist
    if (designation) historyData.designation = designation;
    if (project) historyData.project = project;

    // Handle termination specific fields
    if (eventType === "terminated") {
      historyData.terminationDate = new Date(terminationDate);
      historyData.terminationReason = terminationReason;
    }

    // Handle official details history if present
    if (otherFields.officialDetailsHistory) {
      try {
        let historyItems = [];

        // Parse the history if it's a string
        if (typeof otherFields.officialDetailsHistory === "string") {
          let input = otherFields.officialDetailsHistory;
          let parsedSuccessfully = false;

          // First, try to handle the specific format from the error message
          if (input.includes("employmentCategory: 'full_time'")) {
            try {
              // Convert the string to valid JSON
              const jsonStr = input
                // Handle ObjectId and Date objects
                .replace(/new ObjectId\(([^)]+)\)/g, '"$1"')
                .replace(/new Date\(([^)]+)\)/g, '"$1"')
                // Convert to proper JSON format
                .replace(/([a-zA-Z0-9_]+):/g, '"$1":')
                .replace(/'/g, '"')
                // Handle nested objects
                .replace(/"{\s*/g, "{")
                .replace(/\s*}"/g, "}")
                // Handle array formatting
                .replace(/\[\s*/g, "[")
                .replace(/\s*\]/g, "]")
                // Clean up any remaining whitespace issues
                .replace(/\s+/g, " ")
                .trim();

              // Parse the cleaned JSON string
              const parsed = JSON.parse(`[${jsonStr.replace(/^\[|\]$/g, "")}]`);
              historyItems = Array.isArray(parsed) ? parsed : [parsed];
              parsedSuccessfully = true;
            } catch (parseError) {
              console.error("Error parsing history string:", parseError);
              // Fall through to other parsing methods
            }
          }

          // If we still don't have items, try standard JSON parsing
          if (!parsedSuccessfully) {
            try {
              if (input.trim().startsWith("[")) {
                historyItems = JSON.parse(input);
              } else if (input.trim().startsWith("{")) {
                historyItems = [JSON.parse(input)];
              } else {
                // If it's not valid JSON, treat it as a simple note
                historyItems = [
                  {
                    notes: input,
                    remarks: "other",
                    rawData:
                      otherFields.officialDetailsHistory.substring(0, 100) +
                      "...",
                    createdBy: actionById,
                    updatedAt: new Date(),
                  },
                ];
              }
            } catch (parseError) {
              console.error("Error in standard JSON parsing:", parseError);
              // Fall back to a basic history entry
              historyItems = [
                {
                  notes: "Error parsing history data",
                  remarks: "error",
                  rawData: input.substring(0, 100) + "...",
                  createdBy: actionById,
                  updatedAt: new Date(),
                },
              ];
            }
          }
        }
        // Handle array or single object
        else if (Array.isArray(otherFields.officialDetailsHistory)) {
          historyItems = otherFields.officialDetailsHistory;
        } else if (typeof otherFields.officialDetailsHistory === "object") {
          historyItems = [otherFields.officialDetailsHistory];
        }

        // Process each history item
        historyData.officialDetailsHistory = historyItems.map((item) => {
          // Ensure we have a proper object
          const cleanItem = typeof item === "string" ? { notes: item } : item;

          // Convert string ObjectIds and Dates if needed
          const processValue = (value) => {
            if (!value) return value;
            if (typeof value === "string") {
              // Convert string to ObjectId if it matches the pattern
              if (/^[0-9a-fA-F]{24}$/.test(value)) {
                return new mongoose.Types.ObjectId(value);
              }
              // Convert string to Date if it looks like a date
              if (!isNaN(Date.parse(value))) {
                return new Date(value);
              }
            }
            return value;
          };

          return {
            employmentCategory: cleanItem.employmentCategory || "full_time",
            employmentType: cleanItem.employmentType || "contract",
            contractStartDate: cleanItem.contractStartDate
              ? new Date(cleanItem.contractStartDate)
              : new Date(),
            contractEndDate: cleanItem.contractEndDate
              ? new Date(cleanItem.contractEndDate)
              : null,
            designation: processValue(cleanItem.designation) || null,
            remarks: cleanItem.remarks || "other",
            notes: cleanItem.notes || "No additional notes provided",
            effectiveDate: cleanItem.effectiveDate
              ? new Date(cleanItem.effectiveDate)
              : new Date(),
            createdBy: processValue(cleanItem.createdBy) || actionById,
            updatedAt: new Date(),
          };
        });
      } catch (error) {
        console.error("Error processing officialDetailsHistory:", error);
        // Fallback to a basic history entry if there's an error
        historyData.officialDetailsHistory = [
          {
            notes: "History entry",
            remarks: "other",
            createdBy: actionById,
            updatedAt: new Date(),
          },
        ];
      }

      // Remove from otherFields to avoid duplication
      delete otherFields.officialDetailsHistory;
    }

    // Add any remaining fields
    Object.assign(historyData, otherFields);

    const historyEntry = new EmployeeHistoryModel(historyData);

    await historyEntry.save();

    // Add the history entry to the employee's history array
    employee.history.push(historyEntry._id);

    // Update employee status if this is a status-changing event
    if (["resigned", "terminated"].includes(eventType)) {
      employee.employeeStatus = eventType;
    }

    await employee.save();

    res.status(201).json({
      success: true,
      data: historyEntry,
      message: "Employee history added successfully",
    });
  } catch (error) {
    console.error("Error adding employee history:", error);
    res.status(500).json({
      success: false,
      message: "Failed to add employee history",
      error: error.message,
    });
  }
};

/**
 * @desc    Get history for an employee
 * @route   GET /api/employee/:id/history
 * @access  Private
 */
const getEmployeeHistory = async (req, res) => {
  const { id } = req.params;
  const { page = 1, limit = 10, type } = req.query;
  const pageNum = parseInt(page, 10) || 1;
  const limitNum = parseInt(limit, 10) || 10;

  try {
    // Check if the ID is a valid MongoDB ObjectId
    const isMongoId = /^[0-9a-fA-F]{24}$/.test(id);

    // Handle both string and number employeeNumbers
    const query = isMongoId
      ? { _id: id }
      : {
          $or: [
            { employeeNumber: Number(id) },
            { employeeNumber: id.toString() },
          ],
        };

    // First, find the employee to get their _id
    const employee = await Employee.findOne(query);

    if (!employee) {
      const errorMsg = `No employee found with ID: ${id}`;
      Logger.printError(errorMsg);
      return res.status(404).json({
        success: false,
        message: "Employee not found",
        ...(process.env.NODE_ENV !== "prod" && { query, error: errorMsg }),
      });
    }

    // Build the query for EmployeeHistory
    const historyQuery = {
      employee: employee._id,
      ...(type ? { event: type } : {}), // Filter by event type if provided
    };

    // Get total count for pagination
    const total = await EmployeeHistoryModel.countDocuments(historyQuery);
    const totalPages = Math.ceil(total / limitNum);
    const skip = (pageNum - 1) * limitNum;

    // Get paginated history
    const history = await EmployeeHistoryModel.find(historyQuery)
      .sort({ createdAt: -1 }) // Newest first
      .skip(skip)
      .limit(limitNum)
      .populate({
        path: "actionBy",
        model: "Employee", // Use the Employee model instead of User
        select: "employeeName",
      })
      .lean();

    // Format the response to match the old structure
    const formattedHistory = history.map((item) => {
      // Start with the base fields
      const historyItem = {
        _id: item._id,
        employee: item.employee,
        eventType: item.event, // Use eventType for consistency
        note: item.note,
        remarks: item.remarks,
        actionBy: item.actionBy?._id,
        actionByName: item.actionBy?.employeeName || item.actionByName || "",
        ipAddress: item.ipAddress,
        effectiveDate: item.effectiveDate || item.createdAt,
        createdAt: item.createdAt,
        updatedAt: item.updatedAt,
        __v: item.__v,
      };

      // For official details updates, include changed fields
      if (item.event === "official_details_updated" && item.changedFields) {
        item.changedFields.forEach((change) => {
          historyItem[change.field] = change.newValue;

          // Special handling for designation to keep it as an ID
          if (
            change.field === "designation" &&
            typeof change.newValue === "object"
          ) {
            historyItem.designation = change.newValue._id || change.newValue;
          }
        });
      }

      // For other event types, include all fields directly
      Object.keys(item).forEach((key) => {
        if (
          !historyItem[key] &&
          ![
            "_id",
            "employee",
            "event",
            "actionBy",
            "actionByName",
            "note",
            "remarks",
            "ipAddress",
            "effectiveDate",
            "createdAt",
            "updatedAt",
            "__v",
          ].includes(key)
        ) {
          historyItem[key] = item[key];
        }
      });

      return historyItem;
    });

    res.status(200).json({
      success: true,
      data: formattedHistory,
      message: "Employee history retrieved successfully",
      pagination: {
        total,
        page: pageNum,
        pages: totalPages,
        limit: limitNum,
      },
    });
  } catch (error) {
    const errorMsg = `Error in getEmployeeHistory: ${error.message}`;
    Logger.printError(errorMsg);
    if (process.env.NODE_ENV !== "production") {
      console.error("Detailed error:", error);
    }
    res.status(500).json({
      success: false,
      message: "Failed to fetch employee history",
      ...(process.env.NODE_ENV === "development" && {
        error: error.message,
        stack: error.stack,
      }),
    });
  }
};

module.exports = {
  updateOfficialDetail,
  getOfficialDetails,
  getEmployeeHistory,
  addEmployeeHistory,
};
