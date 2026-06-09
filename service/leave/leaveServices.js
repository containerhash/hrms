const mongoose = require("mongoose");
const leaveRepository = require("../../model/Leave/leaves");
const { Employee } = require("../../model/Employee/Employee");
const leaveTypeRepository = require("../../model/Leave/leaveType");
const {
  changeToNepaliDate,
  formatDateYYYYMMDD,
  calculateRemainingMonthsInYear,
} = require("./../../Utils/dateUtils");
const { sendSlackNotification } = require("./../../Utils/notify");
const { ObjectId } = require("mongodb");
const LeaveBalanceService = require("./leaveBalanceService");
const {
  isLeaveOverlap,
  calculateDifferenceInDays,
  calculateDifferenceInMonths,
  LeaveTypeWithAssignedToEmpObject,
  isLeaveActivationAllowed,
  update_leave_for_attendance,
  remove_attendance_for_rejected_leave,
  getDatesBetween,
} = require("../../Utils/leave.utils");
const { findBridgedWeekendDays } = require("../../Utils/weekendBridging.utils");

const moment = require("moment");
const {
  sendLeaveNotificationTOManager,
  sendLeaveNotificationEmail,
} = require("../mailService");

class LeaveService {
  constructor() { }

  async CreateLeave(leaveTypeModel) {
    try {
      const { employeeId, leaveTypeId, startDate, endDate, isHalfLeave, halfDayPeriod } =
        leaveTypeModel;
      const isSameDay = moment(startDate).isSame(endDate);
      if (isHalfLeave && !isSameDay) {
        throw new Error(
          "Half day leave must have same start date and end date."
        );
      }

      const leaveoverlap = await isLeaveOverlap(employeeId, startDate, endDate);

      if (leaveoverlap) {
        throw new Error(
          "The leave duration overlaps with existing leave. Set Date wisely."
        );
      }

      const [checkLeaveType] = await LeaveTypeWithAssignedToEmpObject(
        leaveTypeId,
        employeeId
      );

      if (!checkLeaveType) {
        throw new Error("LeaveType Does not Exist.");
      }

      const total_leave_applied = isHalfLeave
        ? 0.5
        : calculateDifferenceInDays(startDate, endDate);

      const { accumulated, proportionate, leaveUnit, applicableTo } =
        checkLeaveType;

      const [AssignToObject] = applicableTo;

      let { allowedLeave, remainingLeave, effectiveDate } = AssignToObject;

      // SSOT: Read correct remaining balance from LeaveBalance collection
      remainingLeave = await LeaveBalanceService.getEmployeeRemainingBalance(
        employeeId, leaveTypeId, remainingLeave, startDate
      );

      const bridgedWeekends = await findBridgedWeekendDays(
        employeeId,
        (await Employee.findById(employeeId)).employeeNumber,
        startDate,
        endDate
      );

      // Calculate total requested including bridged weekends
      let total_requested_days = total_leave_applied + bridgedWeekends.length;
      let usedAnnualLeave = false;
      let annualDeficitAmount = 0;

      // Rule 3: Balance Handling - Only bridge/sandwich can trigger negative balance (up to -2)
      if (total_leave_applied > remainingLeave && !leaveTypeModel.isWeekendBridge) {
        throw new Error(`Insufficient Balance. You requested ${total_leave_applied} days but only have ${remainingLeave} days remaining. Basic leave must be covered by balance.`);
      }

      const isAnnualLeave = (await leaveTypeRepository.findOne({ name: "Annual Leave" }))?._id.toString() === leaveTypeId.toString();

      if (total_requested_days > remainingLeave) {
        if (isAnnualLeave) {
          // Current leave is Annual, allow down to -2
          if (remainingLeave - total_requested_days < -2) {
            throw new Error(`Insufficient Annual Leave. Balance cannot go below -2 (currently ${remainingLeave}, requested ${total_requested_days}).`);
          }
          leaveTypeModel.isNegativeBalance = (remainingLeave - total_requested_days < 0);
        } else {
          // Not Annual Leave, try fallback to Annual Leave
          const annualLeaveType = await leaveTypeRepository.findOne({ name: "Annual Leave" });
          if (!annualLeaveType) {
            throw new Error(`Insufficient Balance. ${name} balance is ${remainingLeave} and no Annual Leave found for fallback.`);
          }

          const [annualConfig] = await LeaveTypeWithAssignedToEmpObject(annualLeaveType._id, employeeId);
          if (!annualConfig) {
            throw new Error(`Insufficient Balance and no Annual Leave setup found for fallback.`);
          }

          const annualAssignObj = annualConfig.applicableTo[0];
          const deficit = total_requested_days - remainingLeave;

          // SSOT: Get correct Annual Leave remaining balance
          const annualRemaining = await LeaveBalanceService.getEmployeeRemainingBalance(
            employeeId, annualLeaveType._id, annualAssignObj.remainingLeave, startDate
          );

          if (annualRemaining - deficit < -2) {
            throw new Error(`Insufficient balance. Combined deficit exceeds Annual Leave limit of -2.`);
          }

          leaveTypeModel.isNegativeBalance = true;
          usedAnnualLeave = true;
          annualDeficitAmount = deficit;
        }
      }
      leaveTypeModel.annualLeaveDeficit = annualDeficitAmount;

      const MAX_PENDING_LEAVES = 4;

      await leaveRepository
        .countDocuments({
          employeeId: employeeId,
          status: "pending",
        })
        .then((count) => {
          if (count >= MAX_PENDING_LEAVES) {
            throw new Error(
              `Please wait for a response to your previous Leave request`
            );
          }

          return count;
        });

      //Special Case for Annual Leave and Sick Leave

      if (proportionate) {
        let TotalMonths = calculateDifferenceInMonths(
          formatDateYYYYMMDD(effectiveDate),
          changeToNepaliDate(startDate)
        );

        if (TotalMonths < 0) {
          throw new Error(
            `Leave Duration is earlier than effective date ${formatDateYYYYMMDD(
              effectiveDate
            )}. Set Date wisely.`
          );
        }

        if (TotalMonths === 0) {
          const leaveActivationAllowed = isLeaveActivationAllowed(
            TotalMonths,
            effectiveDate
          );

          if (leaveActivationAllowed) {
            TotalMonths = 0;
          } else {
            throw new Error(
              "Leave will be activated from next month. Try Unpaid Leaves."
            );
          }
        }

        const RemaingMonthsFromEffectiveDate =
          calculateRemainingMonthsInYear(effectiveDate);

        const remainingMonths =
          RemaingMonthsFromEffectiveDate - (TotalMonths + 1);
        const remainingPropertinateLeave = (
          (leaveUnit / 12) *
          remainingMonths
        ).toFixed(2);

        const totalallowedLeaveForthismonths =
          remainingLeave - remainingPropertinateLeave;

        if (total_leave_applied > totalallowedLeaveForthismonths && deficit > 0 && !usedAnnualLeave) {
          // If we are using negative balance logic, we bypass this strict proportional check for now,
          // but if it wasn't already handled by the negative test, we throw.
          if (deficit > 2) {
            throw new Error(
              "Insufficient Leave Balance for this month. Try Unpaid Leave"
            );
          }
        }
      }
      leaveTypeModel.totalLeaveDays = total_leave_applied; // Only store actual requested days here. Weekends will be separate leaves.

      const newLeave = new leaveRepository(leaveTypeModel);

      const leave = await newLeave.save();

      if (leave) {
        const leaveRequestedToDetails = await Employee.findOne({
          _id: leaveTypeModel.requestedTo,
        }).lean();

        const leaveAppliedByDetails = await Employee.findOne({
          _id: leaveTypeModel.employeeId,
        }).lean();

        const leaveRequestInfo = {
          requestedTo: leaveRequestedToDetails.email,
          requestedBy: leaveAppliedByDetails.employeeName,
        };

        const message = `${leaveRequestInfo.requestedBy} has requested a${isHalfLeave ? " half day" : ""} leave for ${changeToNepaliDate(startDate)}${isHalfLeave ? "" : ` - ${changeToNepaliDate(endDate)}`}. For more info, please visit https://hrms.virtuosway.com/`;

        setImmediate(async () => {
          try {
            await sendSlackNotification(message, false, [
              leaveRequestInfo.requestedTo,
            ]);

            await sendLeaveNotificationTOManager(
              leaveRequestInfo.requestedTo,
              message
            );
          } catch (error) {
            console.log(error);
          }
        });
      }
    } catch (error) {
      throw new Error(error.message);
    }
  }

  async GetLeaves(filterValue) {
    try {
      const leaves = await leaveRepository
        .find(filterValue)
        .sort({ startDate: -1, createdAt: -1 })
        .populate([
          {
            path: "employeeId",
            select: "_id employeeName employeeNumber",
          },
          {
            path: "leaveTypeId",
            select: "_id name",
          },
          {
            path: "requestedTo",
            select: "_id employeeName",
          },
          {
            path: "appliedBy",
            select: "_id employeeName employeeNumber",
          },
          {
            path: "validatedBy",
            select: "_id employeeName",
          },
        ]);

      return {
        success: true,
        message: "Leave applied fetched successfully",
        leaves,
      };
    } catch (error) {
      throw error;
    }
  }

  async GetLeavesByLeaveTypeId(leaveTypeId) {
    try {
      const leaves = await leaveRepository
        .findById(mongoose.Types.ObjectId(leaveTypeId))
        .populate([
          {
            path: "employeeId",
            select: "_id employeeName employeeNumber",
          },
          {
            path: "leaveTypeId",
            select: "_id name",
          },
          {
            path: "requestedTo",
            select: "_id employeeName employeeNumber",
          },
          {
            path: "appliedBy",
            select: "_id employeeName employeeNumber",
          },
        ]);

      return {
        success: true,
        message: "Leave applied fetched by ID successfully",
        leaves,
      };
    } catch (error) {
      throw error;
    }
  }

  async GetLeavesByEmployeeId(filterValue) {
    try {
      const leaves = await leaveRepository
        .find(filterValue)
        .sort({ createdAt: -1 })
        .populate([
          {
            path: "employeeId",
            select: "_id employeeName employeeNumber",
          },
          {
            path: "leaveTypeId",
            select: "_id name",
          },
          {
            path: "requestedTo",
            select: "_id employeeName employeeNumber",
          },
          {
            path: "appliedBy",
            select: "_id employeeName employeeNumber",
          },
          {
            path: "validatedBy",
            select: "_id employeeName",
          },
        ]);

      return {
        success: true,
        message: "Leave applied fetched by EmployeeID successfully",
        leaves,
      };
    } catch (error) {
      throw error;
    }
  }

  async GetLeavesByRequestedTo(filterValue) {
    try {
      const leaves = await leaveRepository
        .find(filterValue)
        .sort({ createdAt: -1 })
        .populate([
          {
            path: "employeeId",
            select: "_id employeeName employeeNumber",
          },
          {
            path: "leaveTypeId",
            select: "_id name",
          },
          {
            path: "requestedTo",
            select: "_id employeeName employeeNumber",
          },
          {
            path: "appliedBy",
            select: "_id employeeName employeeNumber",
          },
          {
            path: "validatedBy",
            select: "_id employeeName",
          },
        ]);

      return {
        success: true,
        message: "Leave applied fetched by ManagerID successfully",
        leaves,
      };
    } catch (error) {
      throw error;
    }
  }

  async changeApprovedLeaveDate(id, endDate, isHalfLeave) {
    try {
      const checkLeave = await leaveRepository.findById(id);
      if (checkLeave.status !== "approved") {
        throw new Error("Not Allowed.Please change the status first");
      }

      const isSameDay = moment(checkLeave.startDate).isSame(endDate);
      if (isHalfLeave === true && !isSameDay) {
        return {
          success: false,
          message: "Half day leave must have same start date and end date.",
        };
      }

      const total_days_after_update = isHalfLeave
        ? 0.5
        : calculateDifferenceInDays(checkLeave.startDate, endDate);

      if (checkLeave.totalLeaveDays < total_days_after_update) {
        throw new Error(
          "Duration is larger than original leave.Set Date Wisely."
        );
      }

      const [checkLeaveType] = await LeaveTypeWithAssignedToEmpObject(
        checkLeave.leaveTypeId,
        checkLeave.employeeId
      );

      if (!checkLeaveType) {
        return {
          success: false,
          message: "LeaveType Does not Exist.",
        };
      }

      const { applicableTo } = checkLeaveType;
      const [AssignToObject] = applicableTo;
      let { remainingLeave } = AssignToObject;

      // SSOT: Read correct remaining balance from LeaveBalance collection
      remainingLeave = await LeaveBalanceService.getEmployeeRemainingBalance(
        checkLeave.employeeId, checkLeave.leaveTypeId, remainingLeave, checkLeave.startDate
      );

      let updateRemaingLeave =
        remainingLeave + checkLeave.totalLeaveDays - total_days_after_update;

      const updatedLeave = await leaveRepository.findOneAndUpdate(
        {
          _id: new ObjectId(checkLeave._id),
        },
        {
          $set: {
            endDate: endDate,
            totalLeaveDays: total_days_after_update,
            isHalfLeave: isHalfLeave === true ? isHalfLeave : false,
          },
        },
        { new: true, returnDocument: "after" }
      );
      await leaveTypeRepository.updateOne(
        {
          _id: new ObjectId(checkLeave.leaveTypeId),
          "applicableTo.employeeId": new ObjectId(checkLeave.employeeId),
        },
        { $set: { "applicableTo.$.remainingLeave": updateRemaingLeave } }
      );

      const message = updatedLeave.isHalfLeave
        ? `Your leave has been updated from full to half day on ${changeToNepaliDate(updatedLeave.startDate)}. For more info, please visit hrms.virtuosway.com.`
        : `Your leave ${changeToNepaliDate(checkLeave.startDate)} - ${changeToNepaliDate(checkLeave.endDate)} has been updated by the admin to ${changeToNepaliDate(updatedLeave.startDate)} - ${changeToNepaliDate(updatedLeave.endDate)}. For more information, please visit hrms.virtuosway.com.`;

      const user = await Employee.findById(updatedLeave.employeeId);
      const removedatefrom = moment(endDate).add(1, "day").toDate();
      checkLeave.startDate = removedatefrom;

      setImmediate(async () => {
        try {
          await LeaveBalanceService.syncLeaveBalance(checkLeave.employeeId, checkLeave.leaveTypeId, checkLeave.startDate);
          await remove_attendance_for_rejected_leave(checkLeave);
          isHalfLeave ? await update_leave_for_attendance(updatedLeave) : null;
          await sendSlackNotification(message, false, [user.email]);
        } catch (error) {
          console.log(error);
        }
      });
      return {
        success: true,
        message: "Leave Date changed successfully",
      };
    } catch (error) {
      throw error;
    }
  }

  async UpdatePendingLeave(leaveId, updateData) {
    try {
      const leave = await leaveRepository.findById(leaveId);
      if (!leave) throw new Error("Leave request not found");
      if (leave.status !== "pending") {
        throw new Error("Only pending leave requests can be edited");
      }

      const { startDate, endDate, reason, isHalfLeave, requestedTo, halfDayPeriod } = updateData;

      const oldStartDate = moment(leave.startDate).format("YYYY-MM-DD");
      const oldEndDate = moment(leave.endDate).format("YYYY-MM-DD");
      const newStartDate = moment(startDate || leave.startDate).format("YYYY-MM-DD");
      const newEndDate = moment(endDate || leave.endDate).format("YYYY-MM-DD");

      const dateChanged =
        oldStartDate !== newStartDate ||
        oldEndDate !== newEndDate ||
        (isHalfLeave !== undefined && isHalfLeave !== leave.isHalfLeave) ||
        (halfDayPeriod !== undefined && halfDayPeriod !== leave.halfDayPeriod);

      if (dateChanged) {
        // Overlap check
        const leaveoverlap = await isLeaveOverlap(
          leave.employeeId,
          startDate || leave.startDate,
          endDate || leave.endDate,
          leaveId // Exclude current leave from overlap check
        );

        if (leaveoverlap) {
          throw new Error(
            "The updated leave duration overlaps with existing leave."
          );
        }

        // Re-calculate days
        leave.totalLeaveDays = (
          isHalfLeave !== undefined ? isHalfLeave : leave.isHalfLeave
        )
          ? 0.5
          : calculateDifferenceInDays(
              startDate || leave.startDate,
              endDate || leave.endDate
            );
      }

      leave.startDate = startDate || leave.startDate;
      leave.endDate = endDate || leave.endDate;
      leave.reason = reason || leave.reason;
      leave.isHalfLeave =
        isHalfLeave !== undefined ? isHalfLeave : leave.isHalfLeave;
      leave.halfDayPeriod =
        halfDayPeriod !== undefined ? halfDayPeriod : leave.halfDayPeriod;
      leave.requestedTo = requestedTo || leave.requestedTo;

      const updatedLeave = await leave.save();

      if (dateChanged) {
        const manager = await Employee.findById(leave.requestedTo);
        const employee = await Employee.findById(leave.employeeId);
        const message = `${employee.employeeName} has updated the dates for their pending leave request. New dates: ${changeToNepaliDate(leave.startDate)} to ${changeToNepaliDate(leave.endDate)}.`;

        setImmediate(async () => {
          try {
            await sendSlackNotification(message, false, [manager.email]);
            await sendLeaveNotificationTOManager(manager.email, message);
          } catch (error) {
            console.log(error);
          }
        });
      }

      return {
        success: true,
        message: "Leave request updated successfully",
        leave: updatedLeave,
      };
    } catch (error) {
      throw error;
    }
  }

  async ChangeAppliedLeaveStatus(leaveId, leaveTypeModel) {
    try {
      const { status, note, validatedBy } = leaveTypeModel;
      const checkLeave = await leaveRepository.findById(leaveId);
      if (!checkLeave) {
        throw new Error("Applied Leave  not found");
      }
      const isHalfLeave = checkLeave?.isHalfLeave;

      const leaveoverlap = await isLeaveOverlap(
        checkLeave.employeeId,
        checkLeave.startDate,
        checkLeave.endDate
      );

      if (status === "approved" && leaveoverlap) {
        throw new Error(
          "The leave duration overlaps with existing leave. Set Date wisely."
        );
      }

      const [checkLeaveType] = await LeaveTypeWithAssignedToEmpObject(
        checkLeave.leaveTypeId,
        checkLeave.employeeId
      );

      if (!checkLeaveType) {
        throw new Error("LeaveType Does not Exist.");
      }

      const {
        accumulated,
        proportionate,
        leaveUnit,
        name,
        maximumUnitAllowed,
        applicableTo,
      } = checkLeaveType;

      const total_leave_applied = isHalfLeave
        ? 0.5
        : checkLeave.totalLeaveDays; // Use the stored totalLeaveDays from CreateLeave instead of recalculating

      const bridgedWeekends = await findBridgedWeekendDays(
        checkLeave.employeeId,
        (await Employee.findById(checkLeave.employeeId)).employeeNumber,
        checkLeave.startDate,
        checkLeave.endDate
      );

      const total_requested_days = total_leave_applied + bridgedWeekends.length;

      const [AssignToObject] = applicableTo;
      let { allowedLeave, remainingLeave, effectiveDate } = AssignToObject;

      // SSOT: Read correct remaining balance from LeaveBalance collection
      remainingLeave = await LeaveBalanceService.getEmployeeRemainingBalance(
        checkLeave.employeeId, checkLeave.leaveTypeId, remainingLeave, checkLeave.startDate
      );

      let deficit = total_requested_days - remainingLeave;
      let usedAnnualLeave = false;
      let updateAnnualRemaining = null;
      let annualLeaveTypeId = null;

      let annualDeficitAmount = 0;

      // Rule 3: Balance Handling in Status Change (Approval)
      if (status === "approved" || (checkLeave.status === "rejected" && status === "pending")) {
        // Base leave must be covered by available balance
        if (total_leave_applied > remainingLeave && !checkLeave.isWeekendBridge) {
          throw new Error(`Insufficient Balance. Basic leave (${total_leave_applied} days) must be covered by remaining balance (${remainingLeave} days).`);
        }

        const annualLeaveType = await leaveTypeRepository.findOne({ name: "Annual Leave" });
        const isAnnualLeave = annualLeaveType?._id.toString() === checkLeave.leaveTypeId.toString();
        annualLeaveTypeId = annualLeaveType?._id;

        if (total_requested_days > remainingLeave) {
          if (isAnnualLeave) {
            // Direct Annual Leave: allow down to -2
            if (remainingLeave - total_requested_days < -2) {
              throw new Error(`Balance limit reached. Annual Leave cannot go below -2.`);
            }
            checkLeave.isNegativeBalance = (remainingLeave - total_requested_days < 0);
          } else {
            // Fallback to Annual Leave
            if (!annualLeaveType) {
              throw new Error(`Insufficient balance. No Annual Leave found for fallback.`);
            }

            const [annualConfig] = await LeaveTypeWithAssignedToEmpObject(annualLeaveType._id, checkLeave.employeeId);
            if (!annualConfig) {
              throw new Error(`Insufficient balance and no Annual Leave fallback configured.`);
            }

            const annualAssignObj = annualConfig.applicableTo[0];
            const deficit = total_requested_days - remainingLeave;

            // SSOT: Get correct Annual Leave remaining balance
            const annualRemaining = await LeaveBalanceService.getEmployeeRemainingBalance(
              checkLeave.employeeId, annualLeaveType._id, annualAssignObj.remainingLeave, checkLeave.startDate
            );

            if (annualRemaining - deficit < -2) {
              throw new Error(`Insufficient balance. Deficit of ${deficit} days exceeds Annual Leave limit (-2).`);
            }

            usedAnnualLeave = true;
            annualDeficitAmount = deficit;
            updateAnnualRemaining = annualRemaining - deficit;
          }
        }
      }
      leaveTypeModel.annualLeaveDeficit = annualDeficitAmount;

      //Special Case for Annual Leave and Sick Leave
      if (status === "approved" && proportionate) {
        let TotalMonths = calculateDifferenceInMonths(
          formatDateYYYYMMDD(effectiveDate),
          changeToNepaliDate(checkLeave.startDate)
        );
        if (TotalMonths < 0) {
          throw new Error(
            `Leave Duration is earlier than effective date ${formatDateYYYYMMDD(
              effectiveDate
            )}.Set Date wisely.`
          );
        }

        if (TotalMonths === 0) {
          const leaveActivationAllowed = isLeaveActivationAllowed(
            TotalMonths,
            effectiveDate
          );

          if (leaveActivationAllowed) {
            TotalMonths = 0;
          } else {
            throw new Error(
              "Leave will be activated from next month. Try Unpaid Leaves."
            );
          }
        }

        const RemaingMonthsFromEffectiveDate =
          calculateRemainingMonthsInYear(effectiveDate);

        const remainingMonths =
          RemaingMonthsFromEffectiveDate - (TotalMonths + 1);
        const remainingPropertinateLeave = (
          (leaveUnit / 12) *
          remainingMonths
        ).toFixed(2);

        const totalallowedLeaveForthismonths =
          remainingLeave - remainingPropertinateLeave;

        const deficit = total_requested_days - remainingLeave;
        if (deficit > 0 && !usedAnnualLeave) {
          if (remainingLeave - total_requested_days < -2) {
            throw new Error(
              "Insufficient Leave Balance for this month. Try Unpaid Leave"
            );
          }
        }
      }

      // Handle Balance Updates
      // If usedAnnualLeave is true, the current leave remaining stays at 0, and the deficit is subtracted from Annual Leave

      let leaveTypeRemainingUpdate = remainingLeave;
      let annualLeaveRemainingUpdate = updateAnnualRemaining;

      if (checkLeave.status === "pending" && status === "approved") {
        if (usedAnnualLeave) {
          leaveTypeRemainingUpdate = 0; // Exhaust current leave
          // updateAnnualRemaining already set above
        } else {
          leaveTypeRemainingUpdate = remainingLeave - total_requested_days;
        }
      } else if (checkLeave.status === "approved" && status === "rejected") {
        // Need to restore balance
        if (checkLeave.annualLeaveDeficit > 0) {
          const annualLeaveType = await leaveTypeRepository.findOne({ name: "Annual Leave" });
          if (annualLeaveType) {
            annualLeaveTypeId = annualLeaveType._id;
            const [annualConfig] = await LeaveTypeWithAssignedToEmpObject(annualLeaveTypeId, checkLeave.employeeId);
            const annualAssignObj = annualConfig.applicableTo[0];

            // SSOT: Get correct Annual Leave remaining balance for restore
            const annualRemaining = await LeaveBalanceService.getEmployeeRemainingBalance(
              checkLeave.employeeId, annualLeaveTypeId, annualAssignObj.remainingLeave, checkLeave.startDate
            );

            annualLeaveRemainingUpdate = annualRemaining + checkLeave.annualLeaveDeficit;

            // Primary leave was exhausted (set to 0) + potentially some negative if it was Annual
            // If the primary leave IS Annual Leave, we handle it separately? No, annualLeaveDeficit only applies to fallbacks.
            leaveTypeRemainingUpdate = remainingLeave + (total_requested_days - checkLeave.annualLeaveDeficit);
            usedAnnualLeave = true; // Flag to trigger annual update below
          }
        } else {
          leaveTypeRemainingUpdate = remainingLeave + total_requested_days;
        }
      } else if (checkLeave.status === "rejected" && status === "approved") {
        if (usedAnnualLeave) {
          leaveTypeRemainingUpdate = 0;
          // updateAnnualRemaining set above
        } else {
          leaveTypeRemainingUpdate = remainingLeave - total_requested_days;
        }
      }

      await leaveTypeRepository.updateOne(
        {
          _id: new ObjectId(checkLeave.leaveTypeId),
          "applicableTo.employeeId": new ObjectId(checkLeave.employeeId),
        },
        { $set: { "applicableTo.$.remainingLeave": leaveTypeRemainingUpdate } }
      );

      if (usedAnnualLeave && annualLeaveTypeId) {
        await leaveTypeRepository.updateOne(
          {
            _id: new ObjectId(annualLeaveTypeId),
            "applicableTo.employeeId": new ObjectId(checkLeave.employeeId),
          },
          { $set: { "applicableTo.$.remainingLeave": annualLeaveRemainingUpdate } }
        );
      }

      const updatedLeave = await leaveRepository
        .findByIdAndUpdate(leaveId, leaveTypeModel, { new: true })
        .lean();

      if (!updatedLeave) {
        throw new Error("Applied Leave  not found");
      }

      const leaveAppliedByDetails = await Employee.findOne({
        _id: updatedLeave.employeeId,
      }).lean();
      if (!leaveAppliedByDetails) {
        throw new Error("Employee  not found");
      }
      const message = `Your ${updatedLeave.isHalfLeave ? "half day" : ""} leave for ${changeToNepaliDate(updatedLeave.startDate)}${updatedLeave.isHalfLeave ? "" : " - " + changeToNepaliDate(updatedLeave.endDate)} has been ${updatedLeave.status}. Please visit hrms.virtuosway.com.`;

      setImmediate(async () => {
        try {
          await sendSlackNotification(message, false, [
            leaveAppliedByDetails.email,
          ]);

          await sendLeaveNotificationEmail(
            leaveAppliedByDetails.email,
            message
          );
          if (updatedLeave.status === "approved") {
            updatedLeave.leaveType = name;
            await update_leave_for_attendance(updatedLeave);

            // Handle Bridged Weekends Auto-Creation
            if (bridgedWeekends.length > 0) {
              for (const weekendDateStr of bridgedWeekends) {
                const weekendDate = new Date(weekendDateStr);
                // Check if it already exists
                const existingBridge = await leaveRepository.findOne({
                  employeeId: updatedLeave.employeeId,
                  startDate: weekendDate,
                  endDate: weekendDate,
                  isWeekendBridge: true,
                });

                if (!existingBridge) {
                  const bridgeLeaveData = {
                    employeeId: updatedLeave.employeeId,
                    leaveTypeId: updatedLeave.leaveTypeId,
                    requestedTo: updatedLeave.requestedTo,
                    reason: "Weekend Auto-Count Bridge",
                    startDate: weekendDate,
                    endDate: weekendDate,
                    status: "approved",
                    appliedBy: updatedLeave.appliedBy,
                    validatedBy: updatedLeave.validatedBy,
                    validatedDate: new Date(),
                    totalLeaveDays: 1,
                    isHalfLeave: false,
                    isWeekendBridge: true,
                    parentLeaveId: updatedLeave._id,
                    isNegativeBalance: deficit > 0, // Flag if the overall thing caused negative balance
                  };

                  const bridgeLeave = await new leaveRepository(bridgeLeaveData).save();
                  bridgeLeave.leaveType = name;
                  await update_leave_for_attendance(bridgeLeave);
                }
              }
            }
          }

          if (updatedLeave.status === "rejected") {
            await remove_attendance_for_rejected_leave(updatedLeave);

            // Also reject dependent bridge leaves
            const dependentBridges = await leaveRepository.find({
              parentLeaveId: updatedLeave._id,
              isWeekendBridge: true
            });

            for (const bridge of dependentBridges) {
              bridge.status = "rejected";
              await bridge.save();
              await remove_attendance_for_rejected_leave(bridge);
            }
          }

          // Sync Leave Balance SSOT (recalculate after all changes including bridge leaves)
          await LeaveBalanceService.syncLeaveBalance(updatedLeave.employeeId, updatedLeave.leaveTypeId, updatedLeave.startDate);

        } catch (error) {
          console.log(error);
        }
      });
    } catch (error) {
      throw new Error(error.message);
    }
  }

  async GetAllowedLeaveByLeaveTypeID(leaveTypeId, employeeId) {
    try {
      const leaveTypes = await leaveTypeRepository.findOne({
        _id: mongoose.Types.ObjectId(leaveTypeId),
      });

      if (!leaveTypes) {
        return {
          success: false,
          message: "Leave Type By Id not found",
        };
      }

      const selectedLeaveType = leaveTypes?.applicableTo.find((data) =>
        data.employeeId.equals(mongoose.Types.ObjectId(employeeId))
      );

      if (!selectedLeaveType) {
        return {
          success: false,
          message: "No leave found for this employee",
        };
      }

      return {
        success: true,
        message: "Allowed Leave fetched successfully",
        allowedLeave: selectedLeaveType?.allowedLeave,
      };
    } catch (error) {
      throw error;
    }
  }

  async GetApprovedLeaveByLeaveTypeId(leaveTypeId, employeeId) {
    try {
      const PreviousLeave = await leaveRepository.find({
        employeeId: mongoose.Types.ObjectId(employeeId),
        leaveTypeId: mongoose.Types.ObjectId(leaveTypeId),
        status: "approved",
      });

      let approvedLeaveNumber = 0;
      if (PreviousLeave.length > 0) {
        approvedLeaveNumber = PreviousLeave.reduce(
          (total, leave) => total + leave.totalLeaveDays,
          0
        );
      }

      return {
        success: true,
        message: "Approved Leave fetched successfully",
        approvedLeaveNumber,
      };
    } catch (error) {
      throw error;
    }
  }

  async GetLeaveBalanceByEmpId(leaveTypeId, employeeId) {
    try {
      if (leaveTypeId && employeeId) {
        const [checkLeaveType] = await LeaveTypeWithAssignedToEmpObject(
          leaveTypeId,
          employeeId
        );

        const { applicableTo } = checkLeaveType;
        if (applicableTo === undefined) {
          return {
            success: true,
            message: "Not Applicable ",
            leaveBalance: "Not Applicable ",
          };
        }

        const [AssignToObject] = applicableTo;
        let { allowedLeave, remainingLeave } = AssignToObject;

        if (allowedLeave === undefined || remainingLeave === undefined) {
          return {
            success: true,
            message: "Not Applicable ",
            leaveBalance: "Not Applicable ",
          };
        }

        // SSOT: Use LeaveBalance collection for correct values
        const ssot = await LeaveBalanceService.getSSOTBalance(employeeId, leaveTypeId, new Date());
        let totalLeaveTaken;
        let effectiveAllowed;
        if (ssot) {
          totalLeaveTaken = ssot.usedTotal;
          effectiveAllowed = ssot.openingBalance + ssot.allocationTotal;
          remainingLeave = ssot.remainingTotal;
        } else {
          totalLeaveTaken = allowedLeave - remainingLeave;
          effectiveAllowed = allowedLeave;
        }

        return {
          success: true,
          message: "Leave Balance fetched successfully",
          leaveBalance: `${totalLeaveTaken} / ${effectiveAllowed}`,
        };
      }
    } catch (error) {
      throw error;
    }
  }

  async generateFilterValue(fromDate, toDate) {
    let query = {};
    if (fromDate && !toDate) {
      query.startDate = { $gte: new Date(fromDate) };
    } else if (!fromDate && toDate) {
      query.endDate = { $lte: new Date(toDate) };
    } else if (fromDate && toDate) {
      const convertedFromDate = new Date(fromDate);
      const convertedToDate = new Date(toDate);
      if (convertedFromDate > convertedToDate) {
        throw new Error("startDate cannot be greater than endDate");
      }
      query = {
        startDate: { $gte: convertedFromDate },
        endDate: { $lte: convertedToDate },
      };
    }
    return query;
  }

  async GetLeavesByStatus(status) {
    try {
      await leaveRepository.find({});
    } catch (error) {
      throw error;
    }
  }

  async GetLeaveById(id) {
    try {
      await leaveRepository.find({ id: id });
    } catch (error) { }
  }

  async GetLeaveReport(startDate, endDate, employeeId = null) {
    try {
      await leaveRepository.find({
        startDate: startDate,
      });
    } catch (error) { }
  }

  async UpdateLeave() {
    try {
      await leaveRepository.findByIdAndUpdate();
    } catch (error) { }
  }

  async DeleteLeave(leave_id) {
    try {
      const response = await leaveRepository.findOneAndDelete({
        status: "pending",
        _id: leave_id,
      });
      if (!response) {
        throw new Error("Leave Not Found");
      }
      return {
        success: true,
        message: "Leave Deleted Successfully",
      };
    } catch (error) {
      return {
        success: false,
        message: error.message,
      };
    }
  }

  async AdminDeleteLeave(leave_id) {
    try {
      const leave = await leaveRepository.findById(leave_id);
      if (!leave) {
        return {
          success: false,
          message: "Leave not found",
        };
      }

      if (leave.status !== "cancelled" && leave.status !== "rejected") {
        return {
          success: false,
          message: "Only cancelled or rejected leave requests can be permanently deleted",
        };
      }

      await leaveRepository.findByIdAndDelete(leave_id);
      return {
        success: true,
        message: "Leave permanently deleted",
      };
    } catch (error) {
      return {
        success: false,
        message: error.message,
      };
    }
  }

  async GetEligibleLeaveTypes(employeeId) {
    try {
      const employee = await Employee.findById(employeeId);
      if (!employee) {
        return {
          success: false,
          message: "Employee not found",
        };
      }
      const leaveTypes = await leaveTypeRepository.find({
        applicableTo: { $elemMatch: { employeeId: employeeId } },
      });
      return {
        success: true,
        message: "Leave Types fetched successfully",
        leaveTypes,
      };
    } catch (e) {
      console.log(e);
    }
  }
}
module.exports = { LeaveService };
