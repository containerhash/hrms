const { default: mongoose } = require("mongoose");
const leaveTypeRepository = require("../../model/Leave/leaveType");
const { Employee } = require("../../model/Employee/Employee");
const {
  leaveConfigureService,
} = require("../../service/leave/leaveConfigureService");
const Logger = require("./../../../logger")("leaveConfigureController.js");
const AddLeaveType = async (req, res) => {
  try {
    const { name, maximumUnitAllowed, unit, leaveUnit } = req.body;
    if (!name || !maximumUnitAllowed || !unit || !leaveUnit) {
      return res.status(400).json({
        success: false,
        message: "Please Provide all the required fields",
      });
    }

    const existingLeaveType = await leaveTypeRepository.findOne({
      name,
      isDeleted: false,
    });

    if (existingLeaveType) {
      return res.status(409).json({
        success: false,
        message: "LeaveType with the same name already exists",
      });
    }

    const leaveConfigureServiceInstance = new leaveConfigureService();

    const leaveTypeModel = {
      ...req.body,
    };

    const result =
      await leaveConfigureServiceInstance.AddLeaveType(leaveTypeModel);

    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      return res.status(409).json({
        success: false,
        message: "Cannot create leave type",
      });
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const GetLeaveTypes = async (req, res) => {
  try {
    const leaveConfigureServiceInstance = new leaveConfigureService();

    const result = await leaveConfigureServiceInstance.GetLeaveTypes();

    if (result.success) {
      res.status(200).json({
        success: true,
        message: result.message,
        leaveTypes: result.leaveTypes,
      });
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const GetLeaveTypeById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Leave Type ID",
      });
    }

    const leaveConfigureServiceInstance = new leaveConfigureService();

    const result = await leaveConfigureServiceInstance.GetLeaveTypeById(
      mongoose.Types.ObjectId(id)
    );

    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const UpdateLeaveTypeById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Leave Type ID",
      });
    }
    const leaveConfigureServiceInstance = new leaveConfigureService();

    const leaveTypeModel = {
      ...req.body,
    };

    const result = await leaveConfigureServiceInstance.UpdateLeaveTypeById(
      mongoose.Types.ObjectId(id),
      leaveTypeModel
    );

    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const DeleteLeaveTypeById = async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Leave Type ID",
      });
    }
    const leaveConfigureServiceInstance = new leaveConfigureService();

    const result = await leaveConfigureServiceInstance.DeleteLeaveTypeById(
      mongoose.Types.ObjectId(id)
    );

    if (result.success) {
      res.status(200).json({
        success: true,
        message: result.message,
        leaveTypes: result.leaveTypes,
      });
    } else if (!result.success) {
      res.status(404).json({
        success: false,
        message: result.message,
      });
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const AssignEmployeeByLeaveTypeId = async (req, res) => {
  try {
    const { leaveTypeId, employeeIds, effectiveDate } = req.body;

    if (!Array.isArray(employeeIds) || employeeIds.length === 0) {
      return res.status(404).json({
        success: false,
        message: "Employee IDs array is empty or not provided",
      });
    }

    const leaveConfigureServiceInstance = new leaveConfigureService();

    const leaveTypeModel = {
      employeeIds,
      effectiveDate,
    };

    const result =
      await leaveConfigureServiceInstance.AssignEmployeeByLeaveTypeId(
        mongoose.Types.ObjectId(leaveTypeId),
        leaveTypeModel
      );

    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);

    res.status(500).json({ message: "Something went Wrong" });
  }
};

const RemoveEmployeeByLeaveTypeId = async (req, res) => {
  try {
    const { leaveTypeId, employeeId } = req.body;

    const leaveConfigureServiceInstance = new leaveConfigureService();

    const result =
      await leaveConfigureServiceInstance.RemoveEmployeeByLeaveTypeId(
        mongoose.Types.ObjectId(leaveTypeId),
        mongoose.Types.ObjectId(employeeId)
      );

    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const GetApplicableUserByLeaveTypeId = async (req, res) => {
  try {
    const { leaveTypeId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(leaveTypeId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Leave Type ID",
      });
    }
    const leaveConfigureServiceInstance = new leaveConfigureService();

    const result =
      await leaveConfigureServiceInstance.GetApplicableUserByLeaveTypeId(
        mongoose.Types.ObjectId(leaveTypeId)
      );

    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const GetNotApplicableUserByLeaveTypeId = async (req, res) => {
  try {
    const { leaveTypeId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(leaveTypeId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Leave Type ID",
      });
    }
    const leaveConfigureServiceInstance = new leaveConfigureService();

    const result =
      await leaveConfigureServiceInstance.GetNotApplicableUserByLeaveTypeId(
        mongoose.Types.ObjectId(leaveTypeId)
      );

    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const UpdateAllowedLeaveById = async (req, res) => {
  try {
    const { leaveTypeId } = req.params;
    const { allowedLeaveData } = req.body;

    if (allowedLeaveData < 0) {
      return res.status(404).json({
        success: false,
        message: "Allowed Leave must be 0 or greater",
      });
    }

    const leaveConfigureServiceInstance = new leaveConfigureService();

    const leaveTypeModel = {
      ...req.body,
    };

    const result = await leaveConfigureServiceInstance.UpdateAllowedLeaveById(
      mongoose.Types.ObjectId(leaveTypeId),
      leaveTypeModel
    );
    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const GetAllEmpBalanceSummary = async (req, res) => {
  try {
    const leaveConfigureServiceInstance = new leaveConfigureService();

    const result =
      await leaveConfigureServiceInstance.GetAllEmpBalanceSummary();
    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};
const GetEligibleLeaveTypesByEmpId = async (req, res) => {
  try {
    const leaveConfigureServiceInstance = new leaveConfigureService();

    const result =
      await leaveConfigureServiceInstance.GetEligibleLeaveTypesByEmpId(
        req.params.employeeid
      );
    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};
const GetEmpBalanceSummaryById = async (req, res) => {
  try {
    const { employeeid } = req.params;
    if (!employeeid || employeeid === "undefined" || employeeid === "null") {
      return res.status(400).json({
        success: false,
        message: "Valid employee ID is required",
      });
    }
    const leaveConfigureServiceInstance = new leaveConfigureService();
    const result = await leaveConfigureServiceInstance.GetEmpBalanceSummaryById(
      employeeid
    );
    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const GetLeaveHistoryByEmpId = async (req, res) => {
  const { employeeId, leavetypeid } = req.query;
  const {
    // page = 1,
    // limit = 10,
    fromDate,
    toDate,
  } = req.query;

  let finalEmployeeId = employeeId;
  if (employeeId && !mongoose.Types.ObjectId.isValid(employeeId)) {
    const employeeNumber = isNaN(employeeId) ? employeeId : Number(employeeId);
    const employee = await Employee.findOne({ employeeNumber });
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: 'Employee not found with the provided ID/Number',
      });
    }
    finalEmployeeId = employee._id;
  }

  if (fromDate && toDate && fromDate > toDate) {
    return res
      .status(400)
      .json({ success: false, error: "startDate cannot be after endDate" });
  }

  try {
    const leaveConfigureServiceInstance = new leaveConfigureService();
    const result = await leaveConfigureServiceInstance.GetLeaveHistoryByEmpId(
      finalEmployeeId, 
      leavetypeid,
      fromDate,
      toDate
      // page,
      // limit
    );

    if (result.success) {
      res.status(200).json(result);
    } else {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Something went wrong",
      error: error.message,
    });
  }
};

module.exports = {
  AddLeaveType,
  GetLeaveTypes,
  GetLeaveTypeById,
  UpdateLeaveTypeById,
  DeleteLeaveTypeById,
  AssignEmployeeByLeaveTypeId,
  RemoveEmployeeByLeaveTypeId,
  GetApplicableUserByLeaveTypeId,
  GetNotApplicableUserByLeaveTypeId,
  UpdateAllowedLeaveById,
  GetAllEmpBalanceSummary,
  GetEligibleLeaveTypesByEmpId,
  GetEmpBalanceSummaryById,
  GetLeaveHistoryByEmpId,
};
