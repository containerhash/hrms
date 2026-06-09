const leaveRepository = require("../../model/Leave/leaves");
const { Employee, UpdatedEmployee } = require("../../model/Employee/Employee");
const { findEmployee } = require("../../Utils/employeeUtils");
const WFHRequestRepository = require("../../model/WFH/wfhrequest");
const OutstationRequest = require("../../model/Outstation/outstationRequest");
const { yesterday, today } = require("../../Utils/dateUtils");
const {
  requestAttendace,
} = require("../../model/Attendance/requestAttendance");

const getAllNotification = async (req, res) => {
  try {
    // Get all working employee IDs
    const workingEmployees = await Employee.find({ status: "working" }).select('_id');
    const workingEmployeeIds = workingEmployees.map(emp => emp._id);

    const wfhPendingCount = await WFHRequestRepository.countDocuments({
      status: "pending",
      endDate: { $gte: yesterday },
      employeeId: { $in: workingEmployeeIds }
    });

    const leavealertnotification = await leaveRepository.countDocuments({
      status: "pending",
      endDate: { $gte: yesterday },
      employeeId: { $in: workingEmployeeIds }
    });

    const profilerequestnotification = await UpdatedEmployee.countDocuments({
      status: "pending",
      employeeId: { $in: workingEmployeeIds }
    });

    const attendancerequestNotification = await requestAttendace.countDocuments(
      {
        status: "pending",
        employeeId: { $in: workingEmployeeIds }
      }
    );
    
    const outstationCount = await OutstationRequest.countDocuments({
      status: "pending",
      employeeId: { $in: workingEmployeeIds }
    });

    const totalnotification =
      wfhPendingCount +
      leavealertnotification +
      profilerequestnotification +
      attendancerequestNotification +
      outstationCount;

    res.json({
      success: "true",
      data: {
        wfhPendingCount,
        leavealertnotification,
        profilerequestnotification,
        attendancerequestNotification,
        outstationCount,
        totalnotification,
      },
    });
  } catch (error) {
    res.json({ success: false, message: error.message });
  }
};

const getAllNotificationByUserID = async (req, res) => {
  try {
    const { userSn } = req.params;
    if (userSn === "undefined") {
      throw new Error("User SN NOT DEFINED");
    }
    const employee = await findEmployee(userSn);

    const wfhPendingCount = await WFHRequestRepository.countDocuments({
      status: { $in: ["rejected", "approved", "cancelled"] },
      employeeId: employee._id,
      isReadByUser: false,
    });

    const leavealertnotification = await leaveRepository.countDocuments({
      status: { $in: ["approved", "rejected", "cancelled"] },
      employeeId: employee._id,
      isReadByUser: false,
    });

    const outstationCount = await OutstationRequest.countDocuments({
      status: { $in: ["approved", "rejected", "cancelled"] },
      employeeId: employee._id,
      isReadByUser: false,
    });

    const profilerequestnotification = await UpdatedEmployee.countDocuments({
      status: { $in: ["accepted", "rejected"] },
      employeeId: employee._id,
      isReadByUser: false,
    });

    const attendancerequestNotification = await requestAttendace.countDocuments({
      status: { $in: ["accepted", "rejected"] },
      employeeId: employee._id,
      isReadByUser: false,
    });

    const totalnotification =
      wfhPendingCount +
      leavealertnotification +
      outstationCount +
      profilerequestnotification +
      attendancerequestNotification;

    res.json({
      success: "true",
      data: {
        wfhPendingCount,
        leavealertnotification,
        outstationCount,
        profilerequestnotification,
        attendancerequestNotification,
        totalnotification,
      },
    });
  } catch (error) {
    res.json({ success: false, message: error.message });
  }
};

const getAllNotificationByManagerID = async (req, res) => {
  try {
    const { userSn } = req.params;
    if (userSn === "undefined") {
      throw new Error("User SN NOT DEFINED");
    }
    const employee = await findEmployee(userSn);

    const leavealertnotification = await leaveRepository.countDocuments({
      status: "pending",
      requestedTo: employee._id,
      endDate: { $gte: yesterday },
    });
    const wfhPendingCount = await WFHRequestRepository.countDocuments({
      status: "pending",
      wfh_requestedTo: employee._id,
      endDate: { $gte: yesterday },
    });

    const outstationCount = await OutstationRequest.countDocuments({
      status: "pending",
      requestedTo: employee._id,
    });

    const totalnotification =
      leavealertnotification + wfhPendingCount + outstationCount;

    res.json({
      success: "true",
      data: {
        leavealertnotification,
        wfhPendingCount,
        outstationCount,
        totalnotification,
      },
    });
  } catch (error) {
    res.json({ success: false, message: error.message });
  }
};

const getAllLeaveCount = async (req, res) => {
  try {
    const pendingLeaveCount = await leaveRepository.countDocuments({
      employeeId: req.user.empId,
      status: "pending",
    });

    const approvedLeaveCount = await leaveRepository.countDocuments({
      employeeId: req.user.empId,
      status: "approved",
    });

    const rejectedLeaveCount = await leaveRepository.countDocuments({
      status: "rejected",
      employeeId: req.user.empId,
    });
    res.status(200).json({
      success: true,
      data: {
        approvedLeaveCount,
        pendingLeaveCount,
        rejectedLeaveCount,
      },
    });
  } catch (error) {
    console.log(error);
  }
};
const getAllOutstationCount = async (req, res) => {
  try {
    const pendingOutstationCount = await OutstationRequest.countDocuments({
      employeeId: req.user.empId,
      status: "pending",
    });

    const approvedOutstationCount = await OutstationRequest.countDocuments({
      employeeId: req.user.empId,
      status: "approved",
    });

    const rejectedOutstationCount = await OutstationRequest.countDocuments({
      status: "rejected",
      employeeId: req.user.empId,
    });
    res.status(200).json({
      success: true,
      data: {
        approvedOutstationCount,
        pendingOutstationCount,
        rejectedOutstationCount,
      },
    });
  } catch (error) {
    console.log(error);
  }
};
const markNotificationsAsRead = async (req, res) => {
  try {
    const { userSn } = req.params;
    const { type, recordId } = req.body;
    
    if (!userSn || userSn === "undefined") {
      throw new Error("User SN NOT DEFINED");
    }
    const employee = await findEmployee(userSn);

    const updateQuery = { $set: { isReadByUser: true } };

    if (type && recordId) {
      if (type === "LEAVE") {
        await leaveRepository.updateOne({ _id: recordId, employeeId: employee._id }, updateQuery);
      } else if (type === "WFH") {
        await WFHRequestRepository.updateOne({ _id: recordId, employeeId: employee._id }, updateQuery);
      } else if (type === "OUTSTATION") {
        await OutstationRequest.updateOne({ _id: recordId, employeeId: employee._id }, updateQuery);
      } else if (type === "PROFILE") {
        await UpdatedEmployee.updateOne({ _id: recordId, employeeId: employee._id }, updateQuery);
      } else if (type === "ATTENDANCE") {
        await requestAttendace.updateOne({ _id: recordId, employeeId: employee._id }, updateQuery);
      }
    } else {
      return res.status(400).json({ success: false, message: "Type and recordId are required" });
    }

    res.status(200).json({ success: true, message: "Notifications marked as read" });
  } catch (error) {
    res.json({ success: false, message: error.message });
  }
};

module.exports = {
  getAllLeaveCount,
  getAllNotification,
  getAllNotificationByUserID,
  getAllNotificationByManagerID,
  getAllOutstationCount,
  markNotificationsAsRead
};
