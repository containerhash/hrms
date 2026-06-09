const moment = require('moment');
const Weekend = require('../models/Weekend');
const Employee = require('../model/Employee/Employee');
const Shift = require('../model/Shift/shifts');

/**
 * Process weekend configuration for a specific date
 * @param {Date} targetDate - The date to process
 * @returns {Promise<void>}
 */
const processWeekendConfig = async (targetDate = new Date()) => {
  try {
    const date = moment(targetDate).startOf('day');
    const dayOfWeek = date.day(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
    const weekOfMonth = Math.ceil(date.date() / 7) - 1; // 0 = first week, 1 = second week, etc.
    
    // Find all active weekend configurations that should be applied on this date
    const activeConfigs = await Weekend.find({
      $or: [
        // Non-recurring configs that include this date
        {
          isRecurring: false,
          startDate: { $lte: date.toDate() },
          endDate: { $gte: date.toDate() },
        },
        // Recurring configs that started before or on this date
        {
          isRecurring: true,
          startDate: { $lte: date.toDate() },
        },
      ],
      status: 'active',
    }).populate('temporaryShift').populate('originalShift').populate('employees');

    for (const config of activeConfigs) {
      const { durationType, selectedDays, employees, temporaryShift, originalShift } = config;
      
      // Check if this config applies to the current date
      let shouldApply = false;
      
      if (config.isRecurring) {
        // For recurring configs, check if the current week of month and day of week match
        const weekKey = weekOfMonth.toString();
        if (selectedDays[weekKey] && selectedDays[weekKey].includes(dayOfWeek)) {
          shouldApply = true;
        }
      } else {
        // For non-recurring configs, just check if the date is within the range
        shouldApply = true;
      }

      if (shouldApply) {
        // Apply the temporary shift to all employees in this config
        await Employee.updateMany(
          { _id: { $in: employees.map(e => e._id) } },
          { $set: { shift: temporaryShift._id } }
        );
        
        console.log(`Applied temporary shift ${temporaryShift.shiftName} to ${employees.length} employees on ${date.format('YYYY-MM-DD')}`);
      } else {
        // Revert to original shift if the config doesn't apply to this date
        await Employee.updateMany(
          { _id: { $in: employees.map(e => e._id) } },
          { $set: { shift: originalShift._id } }
        );
      }
    }
    
    // Process any expired non-recurring configs
    await Weekend.updateMany(
      {
        isRecurring: false,
        endDate: { $lt: date.toDate() },
        status: 'active',
      },
      { 
        $set: { 
          status: 'completed',
          revertedAt: new Date(),
        } 
      }
    );
    
  } catch (error) {
    console.error('Error processing weekend configuration:', error);
    throw error;
  }
};

/**
 * Get the current shift for an employee on a specific date
 * @param {string} employeeId - The employee ID
 * @param {Date} [targetDate=new Date()] - The target date
 * @returns {Promise<Object>} The shift information
 */
const getEmployeeShiftForDate = async (employeeId, targetDate = new Date()) => {
  try {
    const date = moment(targetDate).startOf('day');
    const dayOfWeek = date.day(); // 0 = Sunday, 1 = Monday, ..., 6 = Saturday
    const weekOfMonth = Math.ceil(date.date() / 7) - 1; // 0 = first week, 1 = second week, etc.
    
    // Find all active weekend configurations for this employee
    const activeConfigs = await Weekend.find({
      employees: employeeId,
      startDate: { $lte: date.toDate() },
      $or: [
        // Non-recurring configs that include this date
        {
          isRecurring: false,
          endDate: { $gte: date.toDate() },
        },
        // Recurring configs that started before or on this date
        {
          isRecurring: true,
        },
      ],
      status: 'active',
    })
    .sort({ startDate: -1 }) // Get the most recent config first
    .limit(1);

    // Check each config to see if it applies to this date
    for (const config of activeConfigs) {
      const { selectedDays, temporaryShift, originalShift } = config;
      
      // For non-recurring configs, just check if the date is within the range
      if (!config.isRecurring) {
        const tempShift = await Shift.findById(temporaryShift);
        return {
          shift: tempShift,
          isTemporary: true,
          config: {
            id: config._id,
            isRecurring: false,
            startDate: config.startDate,
            endDate: config.endDate,
            reason: config.reason,
          },
        };
      }
      
      // For recurring configs, check if the current week of month and day of week match
      const weekKey = weekOfMonth.toString();
      if (selectedDays[weekKey]?.includes(dayOfWeek)) {
        const tempShift = await Shift.findById(temporaryShift);
        return {
          shift: tempShift,
          isTemporary: true,
          config: {
            id: config._id,
            isRecurring: true,
            startDate: config.startDate,
            selectedDays: config.selectedDays,
            reason: config.reason,
          },
        };
      }
    }
    
    // If no matching config, return the original shift
    const employee = await Employee.findById(employeeId).populate('shift');
    return {
      shift: employee.shift,
      isTemporary: false,
    };
    
  } catch (error) {
    console.error('Error getting employee shift:', error);
    throw error;
  }
};

module.exports = {
  processWeekendConfig,
  getEmployeeShiftForDate,
};
