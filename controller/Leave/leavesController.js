const { default: mongoose } = require("mongoose");
const { LeaveService } = require("../../service/leave/leaveServices");
const fs = require("fs");
const XLSX = require("xlsx");
const {
  changeToEnglishDate,
  calculateRemainingMonthsInYear,
} = require("../../Utils/dateUtils");
const {
  total_allowed_leave_for_this_months,
  propertinateBalanceOfThisYear,
} = require("../../Utils/leave.utils");

const { Employee } = require("../../model/Employee/Employee");
const {
  sendLeaveNotificationTOManager,
  sendLeaveNotificationEmail,
} = require("../../service/mailService");
const leaveTypeRepository = require("../../model/Leave/leaveType");
const leaveRepository = require("../../model/Leave/leaves");
const LeaveBalanceService = require("../../service/leave/leaveBalanceService");
const Logger = require("./../../../logger")("leavesController");
const { previousNepaliYear } = require("../../Utils/dateUtils");
const { th } = require("date-fns/locale");

const CreateLeave = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const {
      employeeId,
      leaveTypeId,
      reason,
      startDate,
      endDate,
      appliedBy,
      requestedTo,
    } = req.body;

    if (
      !employeeId ||
      !leaveTypeId ||
      !reason ||
      !startDate ||
      !endDate ||
      !appliedBy ||
      !requestedTo
    ) {
      throw new Error("Please provide all the required fields");
    }

    if (startDate && endDate && startDate > endDate) {
      throw new Error("startDate cannot be after endDate");
    }

    // Check if employee has completed 15 days of joining
    const employee = await Employee.findById(employeeId);
    if (!employee) {
      throw new Error("Employee not found");
    }

    if (employee.dateOfJoining) {
      let joiningDate;
      const dateStr = employee.dateOfJoining.toString();

      // Handle different date formats
      if (dateStr.match(/^\d{4}-\d{2}-\d{2}$/)) {
        // Handle YYYY-MM-DD format (BS date)
        const [year, month, day] = dateStr.split("-").map(Number);
        joiningDate = changeToEnglishDate(`${year}/${month}/${day}`);
      } else if (dateStr.match(/^\d{4}\/\d{2}\/\d{2}$/)) {
        // Handle YYYY/MM/DD format (BS date)
        joiningDate = changeToEnglishDate(dateStr);
      } else if (employee.dateOfJoining instanceof Date) {
        // If it's already a Date object, use it directly
        joiningDate = new Date(employee.dateOfJoining);
      } else {
        // For any other format, try to create a Date object
        joiningDate = new Date(employee.dateOfJoining);
        if (isNaN(joiningDate.getTime())) {
          throw new Error("Invalid date format for employee's joining date");
        }
      }

      // Set both dates to start of day for accurate comparison
      joiningDate.setHours(0, 0, 0, 0);
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Calculate difference in days
      const diffTime = today.getTime() - joiningDate.getTime();
      const diffDays = Math.floor(diffTime / (1000 * 60 * 60 * 24));

      if (diffDays < 15) {
        throw new Error(
          `Employee must complete 15 days of service before applying for leave. Currently at ${diffDays} days.`
        );
      }
    } else {
      throw new Error(
        "Employee's joining date is not set. Cannot verify leave eligibility."
      );
    }

    const leaveTypeModel = {
      employeeId: mongoose.Types.ObjectId(employeeId),
      leaveTypeId: mongoose.Types.ObjectId(leaveTypeId),
      requestedTo: mongoose.Types.ObjectId(requestedTo),
      ...req.body,
    };
    await LeaveServiceInstance.CreateLeave(leaveTypeModel);
    res
      .status(201)
      .json({ success: true, message: "Leave Request Created Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const GetLeaves = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { fromDate, toDate } = req.query;
    console.log(fromDate, toDate);

    let filterValue;
    try {
      filterValue = await LeaveServiceInstance.generateFilterValue(
        fromDate,
        toDate
      );
    } catch (error) {
      Logger.printError(error, req);
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    const result = await LeaveServiceInstance.GetLeaves(filterValue);

    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    console.log(error);
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const GetLeavesById = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { leaveId } = req.params;
    if (!mongoose.Types.ObjectId.isValid(leaveId)) {
      return res.status(400).json({
        success: false,
        message: "Invalid Leave Id",
      });
    }
    const result = await LeaveServiceInstance.GetLeavesByLeaveTypeId(
      mongoose.Types.ObjectId(leaveId)
    );
    if (result.success) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    console.log(error);
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const GetLeavesByEmployeeId = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { employeeId } = req.params;
    const { fromDate, toDate } = req.query;
    if (!mongoose.Types.ObjectId.isValid(employeeId) || employeeId === "undefined") {
      return res.status(400).json({
        success: false,
        message: "Invalid Employee Id",
      });
    }
    let filterValue;
    try {
      filterValue = await LeaveServiceInstance.generateFilterValue(
        fromDate,
        toDate
      );
    } catch (error) {
      Logger.printError(error, req);
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
    filterValue.employeeId = mongoose.Types.ObjectId(employeeId);

    const result =
      await LeaveServiceInstance.GetLeavesByEmployeeId(filterValue);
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

const GetLeavesByRequestedTo = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { managerId } = req.params;
    const { fromDate, toDate } = req.query;

    if (!mongoose.Types.ObjectId.isValid(managerId) || managerId === "undefined") {
      return res.status(400).json({
        success: false,
        message: "Invalid Manager or Employee Id",
      });
    }

    let filterValue;
    try {
      filterValue = await LeaveServiceInstance.generateFilterValue(
        fromDate,
        toDate
      );
    } catch (error) {
      Logger.printError(error, req);

      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }
    filterValue.$or = [
      { requestedTo: mongoose.Types.ObjectId(managerId) },
      { employeeId: mongoose.Types.ObjectId(managerId) },
    ];

    const result =
      await LeaveServiceInstance.GetLeavesByRequestedTo(filterValue);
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

const UpdatePendingLeave = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { leaveId } = req.params;
    const result = await LeaveServiceInstance.UpdatePendingLeave(
      leaveId,
      req.body
    );
    res.status(200).json(result);
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const ChangeAppliedLeaveStatus = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { leaveId } = req.params;
    const { status, validatedBy } = req.body;

    if (!status || !validatedBy) {
      throw new Error("Please provide all the required fields (status, validatedBy)");
    }

    const leaveTypeModel = {
      validatedBy: mongoose.Types.ObjectId(validatedBy),
      ...req.body,
    };

    await LeaveServiceInstance.ChangeAppliedLeaveStatus(
      mongoose.Types.ObjectId(leaveId),
      leaveTypeModel
    );

    res
      .status(201)
      .json({ success: true, message: "Leave Status Changed Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const cancelLeaveRequest = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { leaveId } = req.params;
    const { note } = req.body;

    if (!note || note.trim() === "") {
      return res.status(400).json({
        success: false,
        message: "Cancel note is required",
      });
    }

    const leaveTypeModel = {
      status: "cancelled",
      note: note,
    };

    await LeaveServiceInstance.ChangeAppliedLeaveStatus(
      mongoose.Types.ObjectId(leaveId),
      leaveTypeModel
    );

    res
      .status(200)
      .json({ success: true, message: "Leave Request Cancelled Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const deleteleave = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { leaveId } = req.params;

    const result = await LeaveServiceInstance.DeleteLeave(
      mongoose.Types.ObjectId(leaveId)
    );

    if (result.success && result.success === true) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went Wrong" });
  }
};

const adminDeleteLeave = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { leaveId } = req.params;

    const result = await LeaveServiceInstance.AdminDeleteLeave(
      mongoose.Types.ObjectId(leaveId)
    );

    if (result.success) {
      res.status(200).json(result);
    } else {
      res.status(400).json(result);
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: "Something went wrong" });
  }
};

const changeAprovedLeaveDate = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { id } = req.params;
    const { endDate, isHalfLeave } = req.body;

    const result = await LeaveServiceInstance.changeApprovedLeaveDate(
      id,
      endDate,
      isHalfLeave
    );

    if (result.success && result.success === true) {
      res.status(200).json(result);
    } else if (!result.success) {
      res.status(404).json({ success: false, error: result });
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};
const GetAllowedLeaveByLeaveTypeID = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { leaveTypeId, employeeId } = req.body;

    if (!employeeId || !leaveTypeId) {
      return res.status(400).json({
        success: false,
        message: "Please provide all the required fields",
      });
    }

    const result = await LeaveServiceInstance.GetAllowedLeaveByLeaveTypeID(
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
const GetApprovedLeaveByLeaveTypeId = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { leaveTypeId, employeeId } = req.body;

    if (!employeeId || !leaveTypeId) {
      return res.status(400).json({
        success: false,
        message: "Please provide all the required fields",
      });
    }

    const result = await LeaveServiceInstance.GetApprovedLeaveByLeaveTypeId(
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
const GetLeaveBalanceByEmpId = async (req, res) => {
  const LeaveServiceInstance = new LeaveService();
  try {
    const { leaveTypeId, employeeId } = req.params;

    if (
      !mongoose.Types.ObjectId.isValid(leaveTypeId) ||
      !mongoose.Types.ObjectId.isValid(employeeId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid Leave Type ID or Employee ID",
      });
    }

    // Get basic leave balance
    const result = await LeaveServiceInstance.GetLeaveBalanceByEmpId(
      mongoose.Types.ObjectId(leaveTypeId),
      mongoose.Types.ObjectId(employeeId)
    );

    if (!result.success) {
      return res.status(404).json(result);
    }

    // Get additional leave type info for pro-rata calculation
    const leaveType = await leaveTypeRepository.aggregate([
      {
        $match: {
          _id: mongoose.Types.ObjectId(leaveTypeId),
          "applicableTo.employeeId": mongoose.Types.ObjectId(employeeId),
        },
      },
      {
        $unwind: "$applicableTo",
      },
      {
        $match: {
          "applicableTo.employeeId": mongoose.Types.ObjectId(employeeId),
        },
      },
      {
        $project: {
          name: 1,
          isProportionate: "$proportionate",
          leaveUnit: 1,
          effectiveDate: "$applicableTo.effectiveDate",
          allowedLeave: "$applicableTo.allowedLeave",
          remainingLeave: "$applicableTo.remainingLeave",
        },
      },
    ]);

    if (leaveType.length === 0) {
      return res.status(200).json(result);
    }

    const leaveInfo = leaveType[0];
    let proRatedInfo = null;

    // SSOT: Override stale aggregation values with LeaveBalance data
    const ssot = await LeaveBalanceService.getSSOTBalance(employeeId, leaveTypeId, new Date());
    let effectiveRemaining = leaveInfo.remainingLeave;
    let effectiveAllowed = leaveInfo.allowedLeave;
    let effectiveTaken;

    if (ssot) {
      effectiveRemaining = ssot.remainingTotal;
      effectiveAllowed = ssot.openingBalance + ssot.allocationTotal;
      effectiveTaken = ssot.usedTotal;
    } else {
      effectiveTaken = leaveInfo.allowedLeave - leaveInfo.remainingLeave;
    }

    // Calculate pro-rated leave if applicable
    if (leaveInfo.isProportionate && leaveInfo.effectiveDate) {
      const effectiveDate = new Date(leaveInfo.effectiveDate);
      const availableProRated = total_allowed_leave_for_this_months(
        leaveInfo.effectiveDate,
        leaveInfo.leaveUnit,
        effectiveRemaining  // Use SSOT-corrected remaining
      );
      const proRatedLeave = parseFloat(
        propertinateBalanceOfThisYear(
          leaveInfo.effectiveDate,
          leaveInfo.leaveUnit
        )
      );

      proRatedInfo = {
        isProRated: true,
        proRatedLeave,
        availableProRated,
        effectiveDate: effectiveDate.toISOString().split("T")[0],
        monthsRemaining: calculateRemainingMonthsInYear(
          leaveInfo.effectiveDate
        ),
      };
    }

    // Check if the employee currently has any negative balance leaves of this type
    const hasNegativeBalance = await leaveRepository.exists({
      employeeId: mongoose.Types.ObjectId(employeeId),
      leaveTypeId: mongoose.Types.ObjectId(leaveTypeId),
      status: "approved",
      isNegativeBalance: true,
    });

    res.status(200).json({
      ...result,
      remainingLeave: effectiveRemaining,
      allowedLeave: effectiveAllowed,
      totalLeaveTaken: effectiveTaken,
      isNegativeBalance: !!hasNegativeBalance,
      proRatedInfo,
      excessEarned: ssot ? ssot.excessEarned : 0,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      success: false,
      message: "Something went wrong while fetching leave balance",
    });
  }
};

const ImportLeaveReport = async (req, res) => {
  try {
    const path = req.file.path;
    const workbook = XLSX.readFile(path, { cellDates: true });
    const sheetNameList = workbook.SheetNames;
    const importLeaveData = XLSX.utils.sheet_to_json(
      workbook.Sheets[sheetNameList[0]]
    );

    if (importLeaveData.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Excel sheet has no data",
      });
    }

    const accumulatedLeaveTypes = await leaveTypeRepository.find({
      accumulated: true,
    });
    console.log(accumulatedLeaveTypes.length);

    const AnnualLeaveReport = [];
    const SickLeaveReport = [];
    for (const leavetype of accumulatedLeaveTypes) {
      for (const record of importLeaveData) {
        const checkEmployee = await Employee.findOne({
          employeeNumber: record["S N"],
        });
        if (checkEmployee) {
          let allowedLeave = leavetype.leaveUnit;
          if (leavetype.name === "Sick Leave") {
            allowedLeave = allowedLeave + record["__EMPTY"];
            const SickLeave = {
              employeeId: checkEmployee._id,
              effectiveDate: "2081-01-01T00:00:00.000+00:00",
              allowedLeave: allowedLeave,
              remainingLeave: allowedLeave,
              previousYearAccumulatedLeave: [
                {
                  year: previousNepaliYear,
                  days: record["__EMPTY"],
                },
              ],
            };

            SickLeaveReport.push(SickLeave);
          }

          if (leavetype.name === "Annual Leave") {
            allowedLeave = allowedLeave + record["Remaining leave"];
            const AnnualLeave = {
              employeeId: checkEmployee._id,
              effectiveDate: "2081-01-01T00:00:00.000+00:00",
              allowedLeave: allowedLeave,
              remainingLeave: allowedLeave,
              previousYearAccumulatedLeave: [
                {
                  year: previousNepaliYear,
                  days: record["Remaining leave"],
                },
              ],
            };
            AnnualLeaveReport.push(AnnualLeave);
          }
        }
      }

      if (leavetype.name === "Sick Leave") {
        await leaveTypeRepository.findOneAndUpdate(
          { _id: mongoose.Types.ObjectId(leavetype._id) },
          {
            $addToSet: {
              applicableTo: {
                $each: SickLeaveReport,
              },
            },
          },
          { new: true }
        );
        console.log(SickLeaveReport.length, `${leavetype.name}`);
        console.log("Updated leave data for ", `${leavetype.name}`);
      }

      if (leavetype.name === "Annual Leave") {
        await leaveTypeRepository.findOneAndUpdate(
          { _id: mongoose.Types.ObjectId(leavetype._id) },
          {
            $addToSet: {
              applicableTo: {
                $each: AnnualLeaveReport,
              },
            },
          },
          { new: true }
        );
        console.log(AnnualLeaveReport.length, `${leavetype.name}`);
        console.log("Updated leave data for ", `${leavetype.name}`);
      }
    }

    fs.unlinkSync(req.file.path);

    // Sync imported balances to LeaveBalance SSOT
    setImmediate(async () => {
      try {
        const allImportedIds = [
          ...AnnualLeaveReport.map((r) => r.employeeId),
          ...SickLeaveReport.map((r) => r.employeeId),
        ];
        const uniqueIds = [
          ...new Set(allImportedIds.map((id) => id.toString())),
        ];
        for (const empId of uniqueIds) {
          for (const lt of accumulatedLeaveTypes) {
            await LeaveBalanceService.syncLeaveBalance(
              empId,
              lt._id,
              new Date()
            );
          }
        }
        console.log(
          `[ImportLeaveReport] Synced LeaveBalance for ${uniqueIds.length} employees.`
        );
      } catch (err) {
        console.error("[ImportLeaveReport] LeaveBalance sync failed:", err);
      }
    });

    return res.status(200).json({
      success: true,
      AnnualLeaveReport,
      SickLeaveReport,
      message: "Leave Updated Successfull",
    });
  } catch (error) {
    console.error(error);
    fs.unlinkSync(req.file.path);
    return res
      .status(500)
      .json({ success: false, message: "Internal server error" });
  }
};
module.exports = {
  CreateLeave,
  GetLeaves,
  GetLeavesById,
  GetLeavesByEmployeeId,
  GetLeavesByRequestedTo,
  ChangeAppliedLeaveStatus,
  GetAllowedLeaveByLeaveTypeID,
  GetApprovedLeaveByLeaveTypeId,
  GetLeaveBalanceByEmpId,
  ImportLeaveReport,
  deleteleave,
  changeAprovedLeaveDate,
  cancelLeaveRequest,
  adminDeleteLeave,
  UpdatePendingLeave,
};
