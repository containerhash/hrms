const { isValidObjectId, default: mongoose } = require("mongoose");
const fs = require("fs");
const XLSX = require("xlsx");
const { uploadMultipleFiles, deleteFile } = require("../../Utils/s3");
const { assetModel } = require("../../model/Asset/assetModel");
const { assetCategoryModel } = require("../../model/Asset/AssetCategory");
const { Employee } = require("../../model/Employee/Employee");
const Department = require("../../model/Department/Department");
const Logger = require("../../../logger")("AssetController.js");
const { getRandomHexColor } = require("../../Utils/colors.utils");
const moment = require("moment");
const {
  sendAssetExcelImportNotification,
} = require("../../service/mailService");
const CompanyLocation = require("../../model/Company/CompanyLocation");
const EmployeeAssetAuditHistory = require("../../model/Asset/Employee_Asset_Audit_Model");
const { changeToNepaliDate } = require("../../Utils/dateUtils");
const IMAGE_BASEURL = process.env.IMAGE_BASEURL;

const addAsset = async (req, res) => {
  try {
    const {
      assetTagId,
      description,
      category,
      purchasedDate,
      brand,
      model,
      cost,
      empId,
    } = req.body;

    //validate if required fields are present
    const requiredFields = [
      assetTagId,
      description,
      category,
      purchasedDate,
      brand,
      model,
      cost,
      empId,
    ];
    if (requiredFields.some((field) => !field)) {
      return res
        .status(404)
        .json({ success: false, error: "Required Fields are missing!" });
    }

    //validate image file
    let uploadedUrls = [];
    // Validate and upload image file only if req.files is not undefined
    if (req.files) {
      const array_of_allowed_files = ["png", "jpeg", "jpg"];
      const max_file_size = 5 * 1024 * 1024; // 5MB

      const isValidFile = (file) => {
        const file_extension = file.originalname.slice(
          ((file.originalname.lastIndexOf(".") - 1) >>> 0) + 2
        );
        return (
          array_of_allowed_files.includes(file_extension) &&
          file.size <= max_file_size
        );
      };

      const validateFiles = (files) => {
        return files.every(isValidFile);
      };

      if (!validateFiles(req.files)) {
        return res.status(406).json({
          success: false,
          error: "Invalid File or File size exceeds beyond 5MB.",
        });
      }

      // Upload to AWS S3 bucket and get URL
      uploadedUrls = await uploadMultipleFiles(req.files);
    }

    //find employee i.e, actionBy - HR
    const employee = await Employee.findById(mongoose.Types.ObjectId(empId));
    if (!employee) {
      return res
        .status(404)
        .json({ success: false, error: "Employee not found!" });
    }

    const asset = await assetModel.create({
      ...req.body,
      image: uploadedUrls,
      assetHistory: [
        {
          event: "created",
          status: "available",
          changedFrom: "No Asset",
          changedTo: "Available",
          actionBy: employee.employeeName,
          note: `Asset was registered | created by ${employee.employeeName}`,
        },
      ],
    });

    res.status(200).json({
      success: true,
      message: "Asset created successfully",
      asset,
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, error: error || "Something went wrong" });
  }
};

const getDashboardCheckOutTableData = async (req, res) => {
  try {
    const { page = 1, limit = 10, status, category, assetTagId } = req.query;
    let query = {};
    query.isDeleted = false;
    if (!status) {
      query.status = { $in: ["available", "assigned"] };
    } else {
      query.status = status;
    }
    if (category && isValidObjectId(mongoose.Types.ObjectId(category))) {
      query.category = mongoose.Types.ObjectId(category);
    }
    if (assetTagId && assetTagId !== "") {
      query.assetTagId = { $regex: new RegExp(assetTagId, "i") };
    }

    //pagination
    const currentPage = Math.max(parseInt(page, 10), 1);
    const count = await assetModel.countDocuments(query);
    const totalPages = Math.ceil(count / limit);
    const validatedPage = Math.min(currentPage, totalPages);
    const skip = (validatedPage - 1) * limit;

    if (skip < 0) {
      return res.status(400).json({
        success: false,
        error: "Data not found!",
        assetSummary: [],
        totalDocuments: 0,
        currentPage: 1,
      });
    }

    const assetSummary = await assetModel
      .find(query)
      .limit(parseInt(limit, 10))
      .skip(skip)
      .populate("category", ["name"])
      .populate("department", ["departmentName"])
      .populate("assignedTo", ["employeeName", "employeeNumber"])
      .select("-__v -assetHistory -createdAt -updatedAt -isDeleted")
      .sort({ createdAt: -1 })
      .exec();

    if (!assetSummary) {
      return res
        .status(400)
        .json({ success: false, error: "Asset Summary not found!" });
    }

    return res.status(200).json({
      success: true,
      message: "Asset Summary data fetched successfully!",
      assetSummary,
      totalDocuments: count,
      currentPage: validatedPage,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error });
  }
};

const getAssetSummary = async (req, res) => {
  try {
    const { page = 1, limit = 10, filterType, filterValue } = req.query;
    let query = {};
    query.isDeleted = false;
    query.status = { $in: ["available", "assigned"] };

    if (filterType && filterValue) {
      if (filterType === "status") {
        query.status = { $regex: filterValue, $options: "i" };
      } else if (filterType === "category" && filterValue !== "") {
        query.category = filterValue;
      } else if (filterType === "assetTagId") {
        query.assetTagId = { $regex: new RegExp(filterValue, "i") };
      }
    }

    //pagination
    const currentPage = Math.max(parseInt(page, 10), 1);
    const count = await assetModel.countDocuments(query);
    const totalPages = Math.ceil(count / limit);
    const validatedPage = Math.min(currentPage, totalPages);
    const skip = (validatedPage - 1) * limit;

    if (skip < 0) {
      return res.status(200).json({
        success: false,
        error: "Data not found!",
        assetSummary: [],
        totalDocuments: 0,
        currentPage: 1,
      });
    }

    const findAssetSummary = await assetModel
      .find(query)
      .limit(parseInt(limit, 10))
      .skip(skip)
      .populate("category", ["name"])
      .populate("department", ["departmentName"])
      .populate("assignedTo", ["employeeName"])
      .populate("location", ["name"])
      .select("-__v -assetHistory -createdAt -updatedAt -isDeleted")
      .sort({ createdAt: -1 })
      .exec();

    if (!findAssetSummary) {
      return res
        .status(400)
        .json({ success: false, error: "Asset Summary not found!" });
    }

    const assetSummary = findAssetSummary.map((asset) => {
      const splitter = asset.assetTagId?.split("-");
      const defaultTagId = splitter?.slice(0, 2)?.join("-") ?? "";
      const remainingTagId = splitter?.[2] ?? "";

      return {
        ...asset.toObject(),
        defaultTagId,
        remainingTagId,
      };
    });

    return res.status(200).json({
      success: true,
      message: "Asset Summary data fetched successfully!",
      assetSummary,
      totalDocuments: count,
      currentPage: validatedPage,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error });
  }
};

const getAssetSummaryById = async (req, res) => {
  try {
    const { id } = req.params;

    let assetId;
    if (id && isValidObjectId(mongoose.Types.ObjectId(id))) {
      assetId = mongoose.Types.ObjectId(id);
    } else {
      return res
        .status(500)
        .json({ success: false, error: "AssetId is invalid!" });
    }

    let assetSummaryById = await assetModel
      .findOne({
        _id: assetId,
        isDeleted: false,
      })
      .populate("category", ["name"])
      .populate("department", ["departmentName"])
      .populate("assignedTo", ["employeeName"])
      .populate("location", ["name"])
      .select("-__v -updatedAt");

    // Sort assetHistory by date in descending order (newest first)
    if (assetSummaryById && assetSummaryById.assetHistory) {
      assetSummaryById.assetHistory.sort((a, b) => {
        const dateA = new Date(a.date).getTime();
        const dateB = new Date(b.date).getTime();
        return dateB - dateA; // Descending order (newest first)
      });
    }

    if (!assetSummaryById) {
      return res
        .status(400)
        .json({ success: false, error: "Asset not found!" });
    }

    return res.status(200).json({
      success: true,
      message: "Asset data fetched successfully!",
      assetSummaryById,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error });
  }
};

const deleteAsset = async (req, res) => {
  try {
    const { id } = req.params;

    let assetId;
    if (id && isValidObjectId(mongoose.Types.ObjectId(id))) {
      assetId = mongoose.Types.ObjectId(id);
    } else {
      return res
        .status(500)
        .json({ success: false, error: "AssetId is invalid!" });
    }

    const asset = await assetModel.findOneAndUpdate(
      { _id: assetId, status: { $ne: "assigned" } },
      { $set: { isDeleted: true } },
      { new: true }
    );

    if (!asset) {
      return res.status(400).json({ success: false, error: "Not Allowed" });
    }

    return res.status(200).json({
      success: true,
      message: `Asset - ${asset?.assetTagId} deleted successfully!`,
      assetTagId: asset.assetTagId,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error });
  }
};

const updateAssetSummary = async (req, res) => {
  try {
    const { id } = req.params;
    const { empId } = req.body;

    let assetId;
    if (id && isValidObjectId(mongoose.Types.ObjectId(id))) {
      assetId = mongoose.Types.ObjectId(id);
    } else {
      return res
        .status(500)
        .json({ success: false, error: "AssetId is invalid!" });
    }

    let uploadedUrls = [];

    if (req.files && req.files.length > 0) {
      const array_of_allowed_files = ["png", "jpeg", "jpg"];
      const max_file_size = 1 * 1024 * 1024; // 1MB

      const isValidFile = (file) => {
        const file_extension = file.originalname.slice(-3).toLowerCase();
        return (
          array_of_allowed_files.includes(file_extension) &&
          file.size <= max_file_size
        );
      };

      const validateFiles = (files) => files.every(isValidFile);

      if (!validateFiles(req.files)) {
        return res.status(406).json({
          success: false,
          error: "Invalid File or File size exceeds beyond 1MB.",
        });
      }

      uploadedUrls = await uploadMultipleFiles(req.files);
    }

    const employee = await Employee.findById(mongoose.Types.ObjectId(empId));
    if (!employee) {
      return res
        .status(404)
        .json({ success: false, error: "Employee not found!" });
    }

    const beforeAsset = await assetModel.findById({
      _id: assetId,
      isDeleted: false,
    });

    const updatedBody = {
      ...req.body,
      // image: uploadedUrls,
      $push: {
        assetHistory: {
          event: beforeAsset?.event,
          status: beforeAsset?.status,
          changedFrom: ' " ',
          changedTo: "Updated",
          actionBy: employee.employeeName,
          note: `Asset was updated by ${employee.employeeName}`,
        },
        ...(uploadedUrls.length > 0 && { image: uploadedUrls }),
      },
    };

    const assetUpdate = await assetModel.findByIdAndUpdate(
      { _id: assetId, isDeleted: false },
      updatedBody,
      {
        new: true,
      }
    );

    if (!assetUpdate) {
      return res
        .status(404)
        .json({ success: false, error: "Asset not found!" });
    }

    const assetUpdatedValue = {
      assetTagId: assetUpdate.assetTagId,
      warrantyInMonth: assetUpdate.warranty,
      assetHistory: assetUpdate.assetHistory,
    };

    // Sync changes to EmployeeAssetAuditHistory (emp_asset_reports)
    // This collection is a denormalized view used by Employee profile
    try {
      const historyUpdateFields = {};
      if (req.body.cost) historyUpdateFields.cost = req.body.cost;
      if (req.body.description)
        historyUpdateFields.description = req.body.description;
      if (req.body.assetTagId)
        historyUpdateFields.assetTagId = req.body.assetTagId;

      if (Object.keys(historyUpdateFields).length > 0) {
        // Update all history records for this asset
        // Note: usage of updateMany to ensure all historical references (if any) or current ones are updated
        // Typically an asset is assigned to one person at a time, but this collection might store history.
        // If we only want to update the *current* assignment's cost, we might filter by status.
        // However, if the asset cost changes, it likely changes for all history or at least the current one.
        // Based on the user request, they want the employee profile to show the new cost.
        await EmployeeAssetAuditHistory.updateMany(
          { assetId: assetId },
          { $set: historyUpdateFields }
        );
      }
    } catch (auditError) {
      Logger.printError("Error syncing asset audit history:", auditError);
      // We don't fail the request if this sync fails, but we log it.
    }

    return res.status(200).json({
      success: true,
      message: "Asset Summary updated successfully!",
      assetUpdatedValue,
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, error: error || "Something went wrong" });
  }
};

const deleteAssetImage = async (req, res) => {
  try {
    const { fileName } = req.params;

    if (!fileName) {
      return res
        .status(400)
        .json({ success: false, error: "File name is required!" });
    }

    // Construct the full image URL
    const imageUrl = `${IMAGE_BASEURL}${fileName}`;

    // First, try to find the asset with this image
    const asset = await assetModel.findOne({ image: imageUrl });

    // If no asset has this image, we can safely clean up from S3 if it exists
    if (!asset) {
      try {
        await deleteFile(fileName);
        return res.status(200).json({
          success: true,
          message: `Image ${fileName} was not found in database, but was cleaned up from S3 if it existed.`,
        });
      } catch (s3Error) {
        // Even if S3 deletion fails, we can still return success since the image wasn't in the database
        Logger.printError("Error cleaning up from S3:", s3Error);
        return res.status(200).json({
          success: true,
          message: `Image ${fileName} was not found in database. S3 cleanup was attempted but may have failed.`,
        });
      }
    }

    // If we get here, we found an asset with this image
    try {
      // First check if the file exists in S3
      try {
        // Try to delete the file - will throw if file doesn't exist
        const s3Response = await deleteFile(fileName);
        if (!s3Response.success) {
          throw new Error(s3Response.error || "Failed to delete from S3");
        }
      } catch (s3Error) {
        // If the error is because file doesn't exist, we can proceed with DB update
        if (
          s3Error.code === "NotFound" ||
          s3Error.message.includes("not found")
        ) {
          throw s3Error;
        }
      }

      const updatedAsset = await assetModel.findOneAndUpdate(
        { _id: asset._id },
        { $pull: { image: imageUrl } },
        { new: true }
      );

      if (!updatedAsset) {
        throw new Error("Failed to update asset in database");
      }

      return res.status(200).json({
        success: true,
        message: `Image ${fileName} has been successfully removed.`,
      });
    } catch (error) {
      Logger.printError("Error in deleteAssetImage:", error);
      return res.status(500).json({
        success: false,
        error: `Failed to process image deletion: ${error.message}`,
      });
    }
  } catch (error) {
    Logger.printError("Error in deleteAssetImage:", error);
    res.status(500).json({
      success: false,
      error: error.message || "Something went wrong",
    });
  }
};

const assetOtherUpdates = async (req, res) => {
  try {
    const {
      assetId,
      actionFor,
      checkOutDate,
      dueDate,
      assignedTo,
      checkOutTo = "person",
      checkOutNote,
      donatedDate,
      donatedTo,
      donatedValue,
      donatedNote,
      checkInDate,
      checkInNote,
      damagedDate,
      damagedNote,
      unusableDate,
      unusableNote,
      location,
      remarks,
      empId,
      newDueDate,
    } = req.body;
    /// Employee_audit_report_ object
    let employee_asset_audit_report = {
      employeeId: null,
      assetId: assetId,
      assetTagId: null,
      description: null,
      status: null,
      cost: null,
      checkOutDate: checkOutDate,
      dueDate: dueDate,
      checkInDate: checkInDate,
      damagedDate: damagedDate,
    };
    let message, updateBody;

    const admin = await Employee.findOne({ email: req.user.email });
    if (!admin) {
      return res
        .status(404)
        .json({ success: false, error: "Employee not found!" });
    }

    const asset = await assetModel.findById(mongoose.Types.ObjectId(assetId));
    if (!asset) {
      return res
        .status(404)
        .json({ success: false, error: "Asset not found!" });
    }
    //updateing asset_audit_report_asset
    employee_asset_audit_report.employeeId = asset.assignedTo;
    employee_asset_audit_report.assetTagId = asset.assetTagId;
    employee_asset_audit_report.description = asset.description;
    employee_asset_audit_report.cost = asset.cost;

    //perform checkout function
    if (actionFor === "checkout") {
      if (asset.event === "checkOut") {
        return res.status(400).json({
          success: false,
          error: "Cannot Perform CheckOut to CheckOut",
        });
      }
      if (!checkOutDate || !dueDate || !checkOutTo || !assignedTo) {
        return res.status(404).json({
          success: false,
          error: "Check-Out required fields are missing!",
        });
      }
      if (checkOutTo === "person") {
        const assignedEmployee = await Employee.findById(
          mongoose.Types.ObjectId(assignedTo)
        );
        if (!assignedEmployee) {
          return res
            .status(404)
            .json({ success: false, error: "Employee not found!" });
        }

        message = "Asset assigned | checkOut successfully.";
        updateBody = {
          status: "assigned",
          event: "checkOut",
          checkOutDate,
          dueDate,
          assignedTo,
          checkOutNote,
          $push: {
            assetHistory: {
              date: new Date(),
              event: "checkOut",
              status: "assigned",
              changedFrom: "Available",
              changedTo: "Assigned",
              actionBy: admin?.employeeName,
              assignEmp: assignedEmployee?.employeeName,
              note: `Asset was allocated | assigned  to ${assignedEmployee?.employeeName} by ${admin?.employeeName} with due date ${changeToNepaliDate(dueDate)}`,
              checkOutDate: new Date(checkOutDate),
              dueDate: new Date(dueDate),
            },
          },
        };

        ///updating asset_audit_report
        employee_asset_audit_report.status = "assigned";
        employee_asset_audit_report.employeeId = assignedEmployee._id;
      } else if (checkOutTo === "department") {
        const departmentExists = await Department.findById(
          mongoose.Types.ObjectId(assignedTo)
        );
        if (!departmentExists) {
          return res
            .status(404)
            .json({ success: false, error: "Department not found!" });
        }

        message = "Asset assigned | checkOut to department successfully.";
        updateBody = {
          status: "assigned",
          event: "checkOut",
          checkOutDate,
          dueDate,
          department: assignedTo,
          assignedTo: null,
          checkOutNote,
          $push: {
            assetHistory: {
              date: new Date(),
              event: "checkOut",
              status: "assigned",
              changedFrom: "Available",
              changedTo: "Assigned",
              actionBy: admin?.employeeName,
              assignEmp: departmentExists?.departmentName,
              note: `Asset was allocated | assigned to ${departmentExists?.departmentName} by ${admin?.employeeName} on ${changeToNepaliDate(checkOutDate)} with due date ${changeToNepaliDate(dueDate)}`,
              checkOutDate: new Date(checkOutDate),
              dueDate: new Date(dueDate),
            },
          },
        };
      }
    }
    //perform donated function
    else if (actionFor === "donate") {
      const asset = await assetModel.findById(mongoose.Types.ObjectId(assetId));

      if (asset.event === "donated") {
        return res.status(400).json({
          success: false,
          error: "Cannot Perform Donated to Donated",
        });
      }

      if (!donatedDate || !donatedTo) {
        return res.status(404).json({
          success: false,
          error: "Donated required fields are missing!",
        });
      }

      if (!asset?.status === "available") {
        return res.status(405).json({
          success: false,
          error: "Cannot donate asset which is not available!",
        });
      }

      message = `Asset donated by Virtuosway to ${donatedTo}.`;
      updateBody = {
        status: "donated",
        event: "donated",
        donatedDate,
        donatedTo,
        donatedValue: donatedValue && donatedValue,
        donatedNote,
        checkInDate: null,
        checkInNote: null,
        $push: {
          assetHistory: {
            date: new Date(),
            event: "donated",
            status: "donated",
            changedFrom: "Available",
            changedTo: "Donated",
            actionBy: admin?.employeeName,
            assignEmp: donatedTo,
            note: `Asset was donated by Virtuosway to ${donatedTo}`,
          },
        },
      };
    }
    //perform checkIn function
    else if (actionFor === "checkin" || actionFor === "available") {
      const asset = await assetModel
        .findById(mongoose.Types.ObjectId(assetId))
        .populate("assignedTo", ["employeeName"]);

      if (asset.event === "checkIn") {
        return res.status(400).json({
          success: false,
          error: "Cannot Perform CheckIn to CheckIn",
        });
      }

      if (!checkInDate) {
        return res.status(404).json({
          success: false,
          error: "Check-In required fields are missing!",
        });
      }

      if (
        actionFor === "checkin" &&
        !asset?.checkOutDate &&
        asset.checkOutDate === null
      ) {
        return res.status(405).json({
          success: false,
          error: "CheckOut asset before performing checkIn",
        });
      }

      message = "Asset returned | checkIn successfully.";
      updateBody = {
        status: "available",
        event: "checkIn",
        checkInDate,
        checkInNote,
        checkOutDate: null,
        dueDate: null,
        assignedTo: null,
        checkOutNote: null,
        donatedDate: null,
        donatedTo: null,
        donatedValue: null,
        donatedNote: null,
        damagedDate: null,
        damagedNote: null,
        $push: {
          assetHistory: {
            date: new Date(checkInDate || new Date()),
            event: "checkIn",
            status: "available",
            changedFrom: "Assigned",
            changedTo: "Available",
            actionBy: admin?.employeeName,
            assignEp: asset?.assignedTo?.employeeName,
            note: `Asset was ${actionFor === "checkin" ? `returned by ${asset?.assignedTo?.employeeName} on ${new Date(checkInDate).toLocaleDateString()}` : actionFor === "available" ? `repaired` : ""}. Processed by ${admin?.employeeName}`,
          },
        },
      };

      ///updating_employee_audit report

      employee_asset_audit_report.status = "returned";
    }
    //perform damaged function
    else if (actionFor === "damage") {
      if (asset.event === "damaged") {
        return res.status(400).json({
          success: false,
          error: "Cannot Perform Damaged to Damaged",
        });
      }
      if (!damagedDate || !location) {
        return res.status(404).json({
          success: false,
          error: "Damaged required fields are missing! Location is required.",
        });
      }
      message = `Asset status changed to damaged successfully.`;
      updateBody = {
        status: "damaged",
        event: "damaged",
        damagedDate,
        damagedNote,
        location,
        checkOutDate: null,
        dueDate: null,
        assignedTo: null,
        checkOutNote: null,
        $push: {
          assetHistory: {
            date: new Date(),
            event: "damaged",
            status: "damaged",
            changedFrom: "Assigned",
            changedTo: "Damaged",
            actionBy: admin?.employeeName,
            note: `Asset was damaged`,
          },
        },
      };

      employee_asset_audit_report.status = "damaged";
    }
    //perform unusable function
    else if (actionFor === "unusable") {
      if (asset.event === "unusable") {
        return res.status(400).json({
          success: false,
          error: "Asset is already marked as unusable",
        });
      }
      if (!unusableDate || !location) {
        return res.status(404).json({
          success: false,
          error: "Unusable required fields are missing! Location is required.",
        });
      }

      message = `Asset marked as unusable successfully.`;
      updateBody = {
        status: "unusable",
        event: "unusable",
        unusableDate,
        unusableNote,
        location,
        checkOutDate: null,
        dueDate: null,
        assignedTo: null,
        checkOutNote: null,
        $push: {
          assetHistory: {
            date: new Date(),
            event: "unusable",
            status: "unusable",
            changedFrom: asset.status,
            changedTo: "Unusable",
            actionBy: admin?.employeeName,
            note: `Asset was marked as unusable`,
          },
        },
      };

      employee_asset_audit_report.status = "unusable";
    }
    // Handle audit-device action
    else if (actionFor === "audit-device") {
      const effectiveDueDate = newDueDate || dueDate;
      if (!effectiveDueDate || !empId) {
        return res.status(400).json({
          success: false,
          error:
            "Due date (newDueDate) and employee ID are required for device audit",
        });
      }

      if (asset.event !== "checkOut") {
        return res.status(400).json({
          success: false,
          error: "Can only audit devices that are checked out",
        });
      }

      const employee = await Employee.findById(mongoose.Types.ObjectId(empId));
      if (!employee) {
        return res.status(404).json({
          success: false,
          error: "Employee not found",
        });
      }

      const oldDueDate = asset.dueDate
        ? new Date(asset.dueDate).toISOString().split("T")[0]
        : "N/A";
      const formattedNewDueDate = new Date(effectiveDueDate)
        .toISOString()
        .split("T")[0];
      const auditRemarks = remarks || "Due date extended";

      message = "Asset due date updated successfully";
      updateBody = {
        dueDate: effectiveDueDate,
        $push: {
          assetHistory: {
            date: new Date(),
            event: "audit",
            status: "assigned",
            changedFrom: `Due: ${changeToNepaliDate(oldDueDate)}`,
            changedTo: `Due: ${changeToNepaliDate(formattedNewDueDate)}`,
            actionBy: admin?.employeeName,
            assignEmp: employee.employeeName,
            remarks: auditRemarks,
            note: `Due date extended from ${changeToNepaliDate(oldDueDate)} to ${changeToNepaliDate(formattedNewDueDate)}. `,
          },
        },
      };

      // Update the audit report
      employee_asset_audit_report.employeeId = employee._id;
      employee_asset_audit_report.status = "due_date_updated";
      employee_asset_audit_report.dueDate = effectiveDueDate;
    }

    const assetUpdate = await assetModel.findByIdAndUpdate(
      { _id: mongoose.Types.ObjectId(assetId), isDeleted: false },
      updateBody,
      {
        new: true,
      }
    );

    if (!assetUpdate) {
      return res
        .status(404)
        .json({ success: false, error: "Asset not found!" });
    }
    if (
      employee_asset_audit_report.employeeId &&
      ["assigned", "damaged", "returned"].includes(
        employee_asset_audit_report.status
      )
    ) {
      await EmployeeAssetAuditHistory.findOneAndUpdate(
        {
          employeeId: mongoose.Types.ObjectId(
            employee_asset_audit_report.employeeId
          ),
          assetId: mongoose.Types.ObjectId(employee_asset_audit_report.assetId),
        },
        employee_asset_audit_report,
        { upsert: true, new: true }
      );
    }

    return res.status(200).json({
      success: true,
      message,
      assetUpdate,
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, error: error || "Something went wrong" });
  }
};

const assetImportFile = async (req, res) => {
  try {
    const { email } = req.body;
    const defaultEmail =
      email === "undefined" || email === undefined
        ? "bpradhan@eeposit.com"
        : email;

    if (!req.file) {
      return res
        .status(400)
        .json({ success: "false", message: "File is required" });
    }

    //hr email
    const admin = await Employee.findOne({ email: req.user.email });

    //get data from excel file
    var filePath = req.file.path;
    let workbook = XLSX.readFile(filePath, { cellDates: true });
    let sheet_name_list = workbook.SheetNames;
    let importAssetData = XLSX.utils.sheet_to_json(
      workbook.Sheets[sheet_name_list[0]]
    );

    //check if excel has no data | empty sheet
    if (importAssetData.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Excel sheet has no data to import",
      });
    }

    //initialize varailable
    let failedRecordsCount = 0;
    const failedRecordsData = [];
    const failedErrorMessage = [];

    //loop starts here - for each record
    for await (let data of importAssetData) {
      try {
        //initialize varailable for calculations

        let assetHistory = [],
          newStatus = "available",
          newEvent = "created",
          assignedEmployeeExists;

        //extract data using alias and initialize with model name
        const {
          "Asset Tag ID": assetTagId,
          Description: description,
          Category: category,
          "Purchased From": purchasedFrom,
          "Purchased Date": purchasedDate,
          Brand: brand,
          Model: model,
          Cost: cost,
          "Serial Number": serialNumber,
          Department: department,
          Location: location,
          "Location Description": locationDescription,
          "Assigned To Person": assignedTo,
          "CheckOut Date": checkOutDate,
          "Due Date": dueDate,
          "CheckOut Note": checkOutNote,
          "Warranty Expiry Date": warrantyExpiryDate,
          "Warranty Length (months)": warranty,
          "Warranty Note": warrantyNote,
          "CheckIn Date": checkInDate,
          "CheckIn Note": checkInNote,
          "Damaged Date": damagedDate,
          "Damaged Note": damagedNote,
          "Donated Date": donatedDate,
          "Donated Note": donatedNote,
          "Donated To": donatedTo,
          "Donated Value": donatedValue,
        } = data;

        //validate if required fields are present
        const requiredFields = [
          assetTagId,
          description,
          category,
          purchasedDate,
          brand,
          model,
          cost,
        ];
        if (requiredFields.some((field) => !field)) {
          throw new Error("Required fields are missing");
        }

        //validate that all field must be present to perform checkOut
        if (
          (checkOutDate || dueDate || assignedTo) &&
          !(checkOutDate && assignedTo)
        ) {
          throw new Error(
            "All dependent fields must be provided to perform checkOut Operation"
          );
        }

        //validation that checkOut must be performed before checkIn
        if (checkInDate && !checkOutDate) {
          throw new Error(
            "Asset must be checkedOut - assigned, before performing checkIn Operation"
          );
        }

        if (
          (donatedDate || donatedTo || donatedNote || donatedValue) &&
          !(donatedDate && donatedTo && donatedNote && donatedValue)
        ) {
          throw new Error(
            "All dependent fields must be provided to perform donated Operation"
          );
        }

        //check if assetTagId already exists
        const checkAssetTagId = await assetModel.findOne({
          assetTagId,
          isDeleted: false,
        });

        if (checkAssetTagId) {
          throw new Error("Asset Tag ID already exists");
        }

        //check category exists, if yes set _id, else create new category with default value
        const categoryFilter = {
          name: {
            $regex: new RegExp(category, "i"),
          },
          isDeleted: false,
        };

        let categoryExists = await assetCategoryModel.findOne(categoryFilter);

        if (!categoryExists) {
          const lastTwoDigitsOfYear = moment().format("YY");
          categoryExists = await assetCategoryModel.create({
            name: category,
            categoryPrefix: category.slice(0, 3),
            description:
              "This category is created using Spreadsheet Upload . Please update!",
            // isDeleted: false, // not needed as it has default value
            assetColorCode: getRandomHexColor(),
            defaultAssetId: `${category.slice(0, 3)}-${lastTwoDigitsOfYear}`,
          });
        }

        //check department exists, else throw error
        const departmentExists = await Department.findOne({
          departmentName: {
            $regex: new RegExp(department, "i"),
          },
        });

        //TODO: In future, if departmentHead exist in excel then, create a new department!
        if (!departmentExists) {
          throw new Error(
            "Department does not exist, Please create using hrms.virtuosway.com"
          );
        }

        // location functionality - 'old' and 'new'
        const dbLocation = await CompanyLocation.findOne({
          name: { $regex: new RegExp(location, "i") },
        });

        if (!dbLocation) {
          throw new Error(
            "Location did not match, Please create using hrms.virtuosway.com"
          );
        }

        //convert date to UTC format
        const purchasedDateUtc =
          purchasedDate && moment.utc(purchasedDate, "YYYY-MM-DD").format();
        const checkOutDateUtc =
          checkOutDate && moment.utc(checkOutDate, "YYYY-MM-DD").format();
        const dueDateUtc =
          dueDate && moment.utc(dueDate, "YYYY-MM-DD").format();
        const checkInDateUtc =
          checkInDate && moment.utc(checkInDate, "YYYY-MM-DD").format();
        const warrantyExpiryDateUtc =
          warrantyExpiryDate &&
          moment.utc(warrantyExpiryDate, "YYYY-MM-DD").format();
        const donatedDateUtc =
          donatedDate && moment.utc(donatedDate, "YYYY-MM-DD").format();
        const damagedDateUtc =
          damagedDate && moment.utc(damagedDate, "YYYY-MM-DD").format();

        //creating employee asset audit report object
        let employee_asset_audit_report = {
          employeeId: null,
          assetId: null,
          assetTagId: assetTagId,
          description: description,
          status: null,
          cost: cost,
          checkOutDate: checkOutDateUtc,
          dueDate: dueDateUtc,
          checkInDate: checkInDateUtc,
          damagedDate: damagedDateUtc,
        };

        //no checkIn or checkOut - simply create an asset
        if (!checkInDate && !checkOutDate && !damagedDate && !donatedDate) {
          newStatus = "available";
          newEvent = "created";
          assetHistory.push({
            event: "created",
            status: "available",
            changedFrom: "No Asset",
            changedTo: "Available",
            actionBy: `${admin?.employeeName}`,
            note: `Asset was registered | created by ${admin?.employeeName}`,
          });
        }
        // Perform checkOut functionality
        else if (
          checkOutDate &&
          // dueDate &&
          assignedTo &&
          !checkInDate &&
          !donatedDate &&
          !damagedDate
        ) {
          // Define the query based on the type of assignedTo
          const query =
            typeof assignedTo === "string"
              ? { employeeName: assignedTo }
              : { employeeNumber: assignedTo };

          // Find the employee based on the query
          assignedEmployeeExists = await Employee.findOne(query);

          if (!assignedEmployeeExists) {
            throw new Error("Assigned To Person or Employee does not exist");
          }

          newStatus = "assigned";
          newEvent = "checkOut";
          assetHistory.push(
            {
              event: "created",
              status: "available",
              changedFrom: "No Asset",
              changedTo: "Available",
              actionBy: `${admin?.employeeName}`,
              note: `Asset was registered | created by ${admin?.employeeName}`,
            },
            {
              date: new Date(checkOutDateUtc),
              event: "checkOut",
              status: "assigned",
              changedFrom: "Available",
              changedTo: "Assigned",
              actionBy: `${admin?.employeeName}`,
              assignEmp: `${assignedEmployeeExists?.employeeName}`,
              note: `Asset was allocated | assigned by ${admin?.employeeName} to ${assignedEmployeeExists?.employeeName}`,
            }
          );

          //performing employee asset audit report
          employee_asset_audit_report.employeeId = assignedEmployeeExists._id;
          employee_asset_audit_report.status = "assigned";
        }
        //perform donated functionality
        else if (donatedDate && donatedTo && !checkOutDate && !checkInDate) {
          newStatus = "donated";
          newEvent = "donated";
          assetHistory.push(
            {
              event: "created",
              status: "available",
              changedFrom: "No Asset",
              changedTo: "Available",
              actionBy: `${admin?.employeeName}`,
              note: `Asset was registered | created by ${admin?.employeeName}`,
            },
            {
              date: new Date(donatedDateUtc),
              event: "donated",
              status: "donated",
              changedFrom: "Available",
              changedTo: "Donated",
              actionBy: `${admin?.employeeName}`,
              assignEmp: donatedTo,
              note: `Asset was donated by Virtuosway to ${donatedTo}`,
            }
          );
        }
        // perform checkIn functionality
        else if (checkOutDate && checkInDate && !damagedDate && !donatedDate) {
          newStatus = "available";
          newEvent = "checkIn";

          const query =
            typeof assignedTo === "string"
              ? { employeeName: assignedTo }
              : { employeeNumber: assignedTo };

          // Find the employee based on the query
          assignedEmployeeExists = await Employee.findOne(query);

          if (!assignedEmployeeExists) {
            throw new Error("Assigned To Person or Employee does not exist");
          }

          assetHistory.push(
            {
              event: "created",
              status: "available",
              changedFrom: "No Asset",
              changedTo: "Available",
              actionBy: `${admin?.employeeName}`,
              note: `Asset was registered | created by ${admin?.employeeName}`,
            },
            {
              date: new Date(checkOutDateUtc),
              event: "checkOut",
              status: "assigned",
              changedFrom: "Available",
              changedTo: "Assigned",
              actionBy: `${admin?.employeeName}`,
              assignEmp: `${assignedEmployeeExists?.employeeName}`,
              note: `Asset was allocated | assigned by ${admin?.employeeName} to ${assignedEmployeeExists?.employeeName}`,
            },
            {
              date: new Date(checkInDateUtc),
              event: "checkIn",
              status: "available",
              changedFrom: "Assigned",
              changedTo: "Available",
              actionBy: `${admin?.employeeName}`,
              assignEmp: `${assignedEmployeeExists?.employeeName}`,
              note: `Asset was returned by ${assignedEmployeeExists?.employeeName}`,
            }
          );

          ///updating employyye aseet audit report
          employee_asset_audit_report.employeeId = assignedEmployeeExists?._id;
          employee_asset_audit_report.status = "returned";
        }
        // perform damaged functionality
        else if (damagedDate && damagedNote && !checkInDate) {
          newStatus = "damaged";
          newEvent = "damaged";
          if (
            typeof assignedTo === "string" ||
            typeof assignedTo === "number"
          ) {
            const query =
              typeof assignedTo === "string"
                ? { employeeName: assignedTo }
                : { employeeNumber: assignedTo };

            // Find the employee based on the query
            assignedEmployeeExists = await Employee.findOne(query);

            if (!assignedEmployeeExists) {
              throw new Error("Assigned To Person or Employee does not exist");
            }

            if (checkOutDate) {
              assetHistory.push(
                {
                  event: "created",
                  status: "available",
                  changedFrom: "No Asset",
                  changedTo: "Available",
                  actionBy: `${admin?.employeeName}`,
                  note: `Asset was registered | created by ${admin?.employeeName}`,
                },
                {
                  date: new Date(checkOutDateUtc),
                  event: "checkOut",
                  status: "assigned",
                  changedFrom: "Available",
                  changedTo: "Assigned",
                  actionBy: `${admin?.employeeName}`,
                  assignEmp: `${assignedEmployeeExists?.employeeName}`,
                  note: `Asset was allocated | assigned by ${admin?.employeeName} to ${assignedEmployeeExists?.employeeName}`,
                },
                {
                  date: new Date(damagedDateUtc),
                  event: "damaged",
                  status: "damaged",
                  changedFrom: "Assigned",
                  changedTo: "Damaged",
                  actionBy: `${admin?.employeeName}`,
                  assignEmp: `${assignedEmployeeExists?.employeeName}`,
                  note: `Asset was damaged by ${assignedEmployeeExists?.employeeName}`,
                }
              );
            }
          } else {
            assetHistory.push(
              {
                event: "created",
                status: "available",
                changedFrom: "No Asset",
                changedTo: "Available",
                actionBy: `${admin?.employeeName}`,
                note: `Asset was registered | created by ${admin?.employeeName}`,
              },
              {
                date: new Date(damagedDateUtc),
                event: "damaged",
                status: "damaged",
                changedFrom: "Available",
                changedTo: "Damaged",
                actionBy: `${admin?.employeeName}`,
                assignEmp: ` - `,
                note: `Asset was damaged`,
              }
            );
          }
          employee_asset_audit_report.employeeId =
            assignedEmployeeExists?._id === undefined
              ? null
              : assignedEmployeeExists?._id;
          employee_asset_audit_report.status = "damaged";
        }

        // Calculate the difference in months
        const warrantyExpiryDateDiff = moment(warrantyExpiryDate);
        const purchasedDateDiff = moment(purchasedDate);
        const warrantyDiffInMonths = warrantyExpiryDateDiff.diff(
          purchasedDateDiff,
          "months"
        );

        //asset create data model
        const assetDataModel = {
          assetTagId,
          description,
          category: categoryExists
            ? mongoose.Types.ObjectId(categoryExists._id)
            : null,
          purchasedFrom,
          purchasedDate: purchasedDate ? purchasedDateUtc : null,
          brand,
          model,
          cost,
          serialNumber,
          department: departmentExists
            ? mongoose.Types.ObjectId(departmentExists._id)
            : null,
          location: dbLocation ? dbLocation._id : null,
          locationDescription,
          assignedTo: assignedEmployeeExists
            ? mongoose.Types.ObjectId(assignedEmployeeExists._id)
            : null,
          checkOutDate: checkOutDate ? checkOutDateUtc : null,
          dueDate: dueDate ? dueDateUtc : null,
          checkOutNote,
          checkInDate: checkInDate ? checkInDateUtc : null,
          checkInNote,
          warrantyExpiryDate: warrantyExpiryDate ? warrantyExpiryDateUtc : null,
          warrantyNote,
          warranty: warranty ? warranty : warrantyDiffInMonths,
          damagedDate: damagedDate ? damagedDateUtc : null,
          damagedNote,
          donatedDate: donatedDate ? donatedDateUtc : null,
          donatedTo,
          donatedNote,
          donatedValue,
          status: newStatus,
          event: newEvent,
          assetHistory,
        };
        //asset model create
        const newlycreateasset = await assetModel.create(assetDataModel);
        employee_asset_audit_report.assetId = newlycreateasset?._id;
        //update employyee asset audit report
        if (
          employee_asset_audit_report.employeeId &&
          ["assigned", "damaged", "returned"].includes(
            employee_asset_audit_report.status
          )
        ) {
          await EmployeeAssetAuditHistory.findOneAndUpdate(
            {
              employeeId: mongoose.Types.ObjectId(
                employee_asset_audit_report.employeeId
              ),
              assetTagId: mongoose.Types.ObjectId(newlycreateasset?._id),
            },
            employee_asset_audit_report,
            { upsert: true, new: true }
          );
        }
      } catch (error) {
        Logger.printError(error, req);
        failedRecordsCount++;
        failedRecordsData.push(data["Asset Tag ID"]);
        failedErrorMessage.push(`${error.message || "Unknown"}`);
        continue;
      }
    }

    //asynchronous version await fs.unlink(filePath);
    try {
      // Attempt to unlink the file
      await fs.unlinkSync(filePath);
      Logger.printInfo(`File ${filePath} successfully deleted.`);
    } catch (error) {
      if (error.code === "ENOENT") {
        // Handle the case where the file does not exist
        Logger.printError(
          `File does not exist or cannot be accessed`,
          filePath
        );
      } else {
        Logger.printError(`Error deleting file`, filePath);
      }
    }

    const formattedResults = {};
    for (
      let i = 0;
      i < Math.min(failedRecordsData.length, failedErrorMessage.length);
      i++
    ) {
      formattedResults[failedRecordsData[i]] = failedErrorMessage[i];
    }
    // Create an array of strings by joining keys and values with a comma
    const formattedArray = Object.entries(formattedResults).map(
      ([key, value]) => `${key} => ${value}`
    );

    //email service
    const assetReport = {
      totalImport: importAssetData.length,
      successfullImport: importAssetData.length - failedRecordsCount,
      failedImportCount: failedRecordsCount,
      failedRecordsData: failedRecordsData,
    };

    const notificationMessage = `Total Import: ${assetReport.totalImport}<br>
    Successfully imported: ${assetReport.successfullImport}<br>
    Failed Import Count: ${assetReport.failedImportCount}<br>
    Failed Import AssetTagId:<br>${
      assetReport.failedRecordsData.length === 0
        ? "null"
        : formattedArray.join("<br>")
    }<br>
    Date: ${moment().format("YYYY-MM-DD")}`;

    await sendAssetExcelImportNotification(defaultEmail, notificationMessage);

    //success response
    res.status(201).json({
      success: true,
      message: `${assetReport.successfullImport} rows added to the database`,
      successImport: assetReport.successfullImport,
      failedImport: failedRecordsCount,
      failedRecordsData,
    });
  } catch (error) {
    try {
      // Attempt to unlink the file
      await fs.unlinkSync(filePath);
      Logger.printInfo(`File ${filePath} successfully deleted.`);
    } catch (error) {
      if (error.code === "ENOENT") {
        // Handle the case where the file does not exist
        Logger.printError(
          `File does not exist or cannot be accessed`,
          filePath
        );
      } else {
        Logger.printError(`Error deleting file`, filePath);
      }
    }
    Logger.printError(error, req);
    return res.status(500).json({
      success: false,
      message: error.message || "Internal Server Error",
    });
  }
};

module.exports = {
  addAsset,
  getDashboardCheckOutTableData,
  getAssetSummary,
  getAssetSummaryById,
  deleteAsset,
  updateAssetSummary,
  deleteAssetImage,
  assetOtherUpdates,
  assetImportFile,
};
