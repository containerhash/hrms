const Employee = require("../model/Employee/Employee").Employee;
const Department = require("../model/Department/Department");
const { Project } = require("../model/manageProject/project");
const LeaveRequest = require("../model/Leave/leaves");
const WFHRequest = require("../model/WFH/wfhrequest"); // Corrected case sensitivity
const OutstationRequest = require("../model/Outstation/outstationRequest");
const AttendanceRequest =
  require("../model/Attendance/requestAttendance").requestAttendace;
const Logger = require("../../logger")("employeeResignationService");

const handleEmployeeResignation = async (employeeId) => {
  try {
    // 1. Remove employee as reporting manager from other employees
    await Employee.updateMany(
      { reportingManager: employeeId },
      { $unset: { reportingManager: 1 } }
    );

    // 2. Remove employee as department head
    await Department.updateMany(
      { departmentHead: employeeId },
      { $unset: { departmentHead: 1 } }
    );

    // 3. Remove employee as project manager
    await Project.updateMany(
      { manager: employeeId },
      { $unset: { manager: 1 } }
    );

    // 3. Remove employee as project manager
    await Employee.updateMany(
      { reportingManager: employeeId },
      { $unset: { reportingManager: 1 } }
    );

    // 4. Cancel all pending requests
    const updatePendingRequests = async (model) => {
      await model.updateMany(
        {
          employeeId,
          status: { $in: ["pending", "requested"] },
        },
        { status: "cancelled" }
      );
    };

    await Promise.all([
      updatePendingRequests(LeaveRequest),
      updatePendingRequests(WFHRequest),
      updatePendingRequests(OutstationRequest),
      updatePendingRequests(AttendanceRequest),
    ]);

    Logger.printInfo(
      `Successfully processed resignation cleanup for employee ${employeeId}`
    );
    return { success: true };
  } catch (error) {
    Logger.printError(`Error in handleEmployeeResignation: ${error.message}`);
    throw error;
  }
};

module.exports = {
  handleEmployeeResignation,
};
