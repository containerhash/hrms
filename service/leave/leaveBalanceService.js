const mongoose = require("mongoose");
const LeaveBalance = require("../../model/Leave/leaveBalance");
const LeaveType = require("../../model/Leave/leaveType");
const Leave = require("../../model/Leave/leaves");
const { Employee } = require("../../model/Employee/Employee");
const { getNepaliYearStartAndEndDates, nepaliMonthDays, getYearFromEnglishUTC } = require("../../Utils/dateUtils");

class LeaveBalanceService {
  /**
   * Synchronize LeaveBalance and LeaveType models based on actual leaves in database
   * @param {string} employeeId 
   * @param {string} leaveTypeId 
   * @param {Date|string} date - Any date within the BS year to sync
   */
  static async syncLeaveBalance(employeeId, leaveTypeId, date) {
    try {
      const year = getYearFromEnglishUTC(date);
      const leaveTypeDoc = await LeaveType.findById(leaveTypeId);
      if (!leaveTypeDoc) throw new Error("Leave Type not found");

      const typeKey = leaveTypeDoc.name.toLowerCase().includes("annual") ? "annual" : 
                      leaveTypeDoc.name.toLowerCase().includes("sick") ? "sick" : null;
      
      if (!typeKey) return; // Only track annual and sick in LeaveBalance for now

      const { startDate, endDate } = getNepaliYearStartAndEndDates(year, nepaliMonthDays);

      // 1. Calculate usedTotal from ground truth (leaves collection)
      const approvedLeaves = await Leave.find({
        employeeId: employeeId,
        leaveTypeId: leaveTypeId,
        status: "approved",
        startDate: { $gte: startDate, $lte: endDate }
      });

      const usedTotal = approvedLeaves.reduce((sum, l) => sum + (l.totalLeaveDays || 0), 0);

      // 2. Update LeaveBalance record
      const balanceRecord = await LeaveBalance.findOne({
        employeeId: employeeId,
        year: year,
        leaveType: typeKey
      });

      if (balanceRecord) {
        const remainingTotal = balanceRecord.openingBalance + balanceRecord.allocationTotal - usedTotal;
        balanceRecord.usedTotal = usedTotal;
        balanceRecord.remainingTotal = remainingTotal;
        await balanceRecord.save();
        console.log(`[LeaveBalanceService] Synced ${balanceRecord.employeeName} ${typeKey} ${year}: used=${usedTotal}, remaining=${remainingTotal}`);
      }

      // 3. Sync back to LeaveType.applicableTo for old-logic compatibility
      await LeaveType.updateOne(
        {
          _id: leaveTypeId,
          "applicableTo.employeeId": employeeId
        },
        {
          $set: {
            "applicableTo.$.remainingLeave": balanceRecord ? balanceRecord.remainingTotal : 0
          }
        }
      );

    } catch (error) {
      console.error("[LeaveBalanceService] Sync failed:", error);
    }
  }

  /**
   * Synchronize changes to allocation (allowedLeave)
   * @param {string} employeeId 
   * @param {string} leaveTypeId 
   * @param {number} newAllowedLeave 
   * @param {Date|string} date 
   */
  static async updateAllocation(employeeId, leaveTypeId, newAllowedLeave, date) {
    try {
      const year = getYearFromEnglishUTC(date);
      const leaveTypeDoc = await LeaveType.findById(leaveTypeId);
      if (!leaveTypeDoc) return;

      const typeKey = leaveTypeDoc.name.toLowerCase().includes("annual") ? "annual" : 
                      leaveTypeDoc.name.toLowerCase().includes("sick") ? "sick" : null;
      if (!typeKey) return;

      const balanceRecord = await LeaveBalance.findOne({
        employeeId: employeeId,
        year: year,
        leaveType: typeKey
      });

      if (balanceRecord) {
        // allocationTotal in LeaveBalance is the allocation for this year
        // newAllowedLeave in LeaveType is openingBalance + allocationTotal
        const newAllocation = newAllowedLeave - balanceRecord.openingBalance;
        balanceRecord.allocationTotal = newAllocation;
        balanceRecord.remainingTotal = balanceRecord.openingBalance + newAllocation - balanceRecord.usedTotal;
        await balanceRecord.save();
        console.log(`[LeaveBalanceService] Updated allocation for ${balanceRecord.employeeName} ${typeKey} ${year}: allocation=${newAllocation}, remaining=${balanceRecord.remainingTotal}`);
      }
    } catch (error) {
      console.error("[LeaveBalanceService] Allocation update failed:", error);
    }
  }

  /**
   * Get the SSOT LeaveBalance record for an employee+leaveType+date.
   * Returns null if no record exists.
   * @param {string} employeeId 
   * @param {string} leaveTypeId 
   * @param {Date|string} date - Any date within the BS year
   * @returns {Object|null} { openingBalance, allocationTotal, usedTotal, remainingTotal, excessEarned, year, leaveType }
   */
  static async getSSOTBalance(employeeId, leaveTypeId, date) {
    try {
      const year = getYearFromEnglishUTC(date || new Date());
      const leaveTypeDoc = await LeaveType.findById(leaveTypeId);
      if (!leaveTypeDoc) return null;

      const typeKey = leaveTypeDoc.name.toLowerCase().includes("annual") ? "annual" :
                      leaveTypeDoc.name.toLowerCase().includes("sick") ? "sick" : null;
      if (!typeKey) return null;

      const record = await LeaveBalance.findOne({
        employeeId: employeeId,
        year: year,
        leaveType: typeKey
      }).lean();

      return record || null;
    } catch (error) {
      console.error("[LeaveBalanceService] getSSOTBalance failed:", error);
      return null;
    }
  }

  /**
   * Get the correct remaining balance for an employee+leaveType. 
   * Reads from SSOT first, falls back to applicableTo.remainingLeave.
   * @param {string} employeeId 
   * @param {string} leaveTypeId 
   * @param {number} fallbackRemaining - The applicableTo.remainingLeave value as fallback
   * @param {Date|string} date - Any date to determine the BS year
   * @returns {number} The correct remaining leave balance
   */
  static async getEmployeeRemainingBalance(employeeId, leaveTypeId, fallbackRemaining, date) {
    const ssot = await this.getSSOTBalance(employeeId, leaveTypeId, date || new Date());
    if (ssot) {
      return ssot.remainingTotal;
    }
    return fallbackRemaining;
  }

  /**
   * Batch synchronize balances for multiple employees (useful for imports)
   * @param {Array<string>} employeeIds 
   * @param {string} leaveTypeId 
   * @param {Date|string} date 
   */
  static async batchSync(employeeIds, leaveTypeId, date) {
    console.log(`[LeaveBalanceService] Starting batch sync for ${employeeIds.length} employees...`);
    for (const id of employeeIds) {
      await this.syncLeaveBalance(id, leaveTypeId, date);
    }
    console.log(`[LeaveBalanceService] Batch sync completed.`);
  }
}

module.exports = LeaveBalanceService;
