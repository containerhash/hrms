const Logger = require("../../logger")("Offboarding");
const { Employee } = require("../model/Employee/Employee");
const WFHGroup = require("../model/WFH/wfhgroup");
const WFHRequest = require("../model/WFH/wfhrequest");
const LeaveRequest = require("../model/Leave/leaves");
const { requestAttendace } = require("../model/Attendance/requestAttendance");
const AssignShift = require("../model/Shift/assignShift");

async function cleanupEmployeeAssociations(employeeId) {
  const employee = await Employee.findById(employeeId).select(
    "_id employeeName employeeNumber email status dateOfResignation"
  );
  if (!employee) {
    Logger.warn(`Employee ${employeeId} not found`);
    return { ok: false, reason: "not_found" };
  }

  const employeeIdStr = String(employee._id);
  Logger.printInfo(
    `Immediate cleanup for ${employee.employeeName} (${employee.employeeNumber})`
  );

  // 1) Cancel pending WFH requests
  const wfhRes = await WFHRequest.updateMany(
    { employeeId: employee._id, status: "pending" },
    { $set: { status: "rejected", reason: "Employee offboarded" } }
  );

  // 2) Cancel pending Leave requests
  const leaveRes = await LeaveRequest.updateMany(
    { employeeId: employee._id, status: "pending" },
    { $set: { status: "rejected", note: "Employee offboarded" } }
  );

  // 3) Cancel pending Attendance requests
  const attRes = await requestAttendace.updateMany(
    { employeeId: employee._id, status: "pending" },
    { $set: { status: "rejected", reason: "Employee offboarded" } }
  );

  // 4) Remove from WFH groups
  const wfhGroupRes = await WFHGroup.updateMany(
    { "applicableTo.employeeId": employee._id },
    { $pull: { applicableTo: { employeeId: employee._id } } }
  );

  // 5) Remove from Assigned shifts (assignTo is array of strings)
  const shiftRes = await AssignShift.updateMany(
    { assignTo: employeeIdStr },
    { $pull: { assignTo: employeeIdStr } }
  );

  // 6) Clear reportingManager for subordinates
  const subRes = await Employee.updateMany(
    {
      reportingManager: employee._id,
      status: { $nin: ["resigned", "terminated"] },
    },
    { $set: { reportingManager: null } }
  );

  Logger.printInfo(`Immediate cleanup summary for ${employee.employeeNumber}:
  - WFH pending rejected: ${wfhRes.modifiedCount}
  - Leave pending rejected: ${leaveRes.modifiedCount}
  - Attendance pending rejected: ${attRes.modifiedCount}
  - WFH groups removed from: ${wfhGroupRes.modifiedCount}
  - Shifts updated: ${shiftRes.modifiedCount}
  - Subordinates updated (reportingManager cleared): ${subRes.modifiedCount}`);

  return { ok: true };
}

module.exports = {
  cleanupEmployeeAssociations,
};
