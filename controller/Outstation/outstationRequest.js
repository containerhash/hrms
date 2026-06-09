const mongoose = require("mongoose");
const OutstationModal = require("../../model/Outstation/outstationRequest");
const Employee = require("../../model/Employee/Employee").Employee;

// Add new outstation request
const addOutstationRequest = async (req, res) => {
  try {
    const { requestedTo, startDate, endDate, summary, note, destination } = req.body;
    const employeeId = req.body.employeeId || req.user.empId;
    if (!employeeId || !requestedTo || !startDate || !endDate || !summary || !destination) {
      return res
        .status(400)
        .json({ success: false, message: "Missing required fields." });
    }
    if (new Date(startDate) > new Date(endDate)) {
      return res
        .status(400)
        .json({ success: false, message: "startDate cannot be after endDate" });
    }
    const request = await OutstationModal.create({
      employeeId,
      requestedTo,
      startDate,
      endDate,
      summary,
      note,
      destination,
    });
    res.status(201).json({
      success: true,
      message: "Outstation request submitted.",
      request,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Get outstation requests (by role)
const getOutstationRequests = async (req, res) => {
  try {
    let filter = {};
    const { role, page = 1, limit = 10 } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);

    // Set filter based on user role
    if (role === "ADMIN" && req.user.role === "ADMIN") {
      // Admins can see all requests
    } else if (role === "MANAGER" && req.user.role === "MANAGER") {
      // Managers can see all requests assigned to them
      filter.requestedTo = req.user.empId;
    } else if (role === "USER" || req.user.role === "USER") {


      filter.employeeId = req.user.empId;
    }
      const requests = await OutstationModal.find(filter)
      .populate({
        path: "employeeId",
        select: "employeeName designation designationLevel",
        populate: { path: "designation", select: "title" },
      })
      .populate({
        path: "requestedTo",
        select: "employeeName designation designationLevel",
        populate: { path: "designation", select: "title" },
      })
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);
    const totalCount = await OutstationModal.countDocuments(filter);
    res.status(200).json({
      success: true,
      requests,
      pagination: {
        total: totalCount,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalCount / limitNum),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Approve or reject outstation request
const changeOutstationRequestStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, note } = req.body;
    if (!["approved", "rejected"].includes(status)) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid status." });
    }
    const request = await OutstationModal.findByIdAndUpdate(
      id,
      { status, note },
      { new: true }
    );
    if (!request) {
      return res
        .status(404)
        .json({ success: false, message: "Request not found." });
    }
    res.status(200).json({ success: true, request });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Get pending outstation requests (admin/manager only)
const getPendingOutstationRequests = async (req, res) => {
  try {
    let filter = { status: { $regex: /^pending$/i } }; // Only pending status
    const { role, page = 1, limit = 100 } = req.query;
    const pageNum = parseInt(page);
    const limitNum = parseInt(limit);

    // Set filter based on user role
    if (role === "ADMIN" && req.user.role === "ADMIN") {
      // Admins can see all pending requests
    } else if (role === "MANAGER" && req.user.role === "MANAGER") {
      // Managers can see pending requests assigned to them
      filter.requestedTo = req.user.empId;
    } else if (role === "USER" || req.user.role === "USER") {
      // Users can see their own pending requests only
      filter.employeeId = req.user.empId;
    }
    const requests = await OutstationModal.find(filter)
      .populate({
        path: "employeeId",
        select: "employeeName designation designationLevel",
        populate: { path: "designation", select: "title" },
      })
      .populate({
        path: "requestedTo",
        select: "employeeName designation designationLevel",
        populate: { path: "designation", select: "title" },
      })
      .sort({ createdAt: -1 })
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum);
    const totalCount = await OutstationModal.countDocuments(filter);
    res.status(200).json({
      success: true,
      requests,
      pagination: {
        total: totalCount,
        page: pageNum,
        limit: limitNum,
        totalPages: Math.ceil(totalCount / limitNum),
      },
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Delete pending outstation request
const deletePendingOutstationRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const request = await OutstationModal.findById(id);
    if (!request) {
      return res
        .status(404)
        .json({ success: false, message: "Request not found." });
    }
    if (request.status !== "pending") {
      return res.status(403).json({
        success: false,
        message: "Cannot delete non-pending request.",
      });
    }
    await OutstationModal.findByIdAndDelete(id);
    res.status(200).json({ success: true, message: "Request deleted." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Edit a pending outstation request
const editOutstationRequest = async (req, res) => {
  try {
    const { id } = req.params;
    const { destination, startDate, endDate, requestedTo, summary } = req.body;

    const request = await OutstationModal.findById(id);
    if (!request) {
      return res
        .status(404)
        .json({ success: false, message: "Request not found." });
    }
    if (request.status !== "pending") {
      return res.status(403).json({
        success: false,
        message: "Only pending requests can be edited.",
      });
    }

    const updateData = {};
    if (destination !== undefined) updateData.destination = destination;
    if (startDate !== undefined) updateData.startDate = startDate;
    if (endDate !== undefined) updateData.endDate = endDate;
    if (requestedTo !== undefined) updateData.requestedTo = requestedTo;
    if (summary !== undefined) updateData.summary = summary;

    if (updateData.startDate && updateData.endDate) {
      if (new Date(updateData.startDate) > new Date(updateData.endDate)) {
        return res
          .status(400)
          .json({ success: false, message: "startDate cannot be after endDate" });
      }
    }

    const updated = await OutstationModal.findByIdAndUpdate(id, updateData, {
      new: true,
    })
      .populate({
        path: "employeeId",
        select: "employeeName designation designationLevel",
        populate: { path: "designation", select: "title" },
      })
      .populate({
        path: "requestedTo",
        select: "employeeName designation designationLevel",
        populate: { path: "designation", select: "title" },
      });

    res.status(200).json({ success: true, request: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  addOutstationRequest,
  getOutstationRequests,
  changeOutstationRequestStatus,
  deletePendingOutstationRequest,
  getPendingOutstationRequests,
  editOutstationRequest,
};
