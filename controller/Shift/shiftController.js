const { Employee } = require("../../model/Employee/Employee");
const shiftModel = require("../../model/Shift/shifts");
const { default: mongoose } = require("mongoose");
const { Device } = require("../../model/Zk/Device");

//shift111
const Logger = require("./../../../logger")("ShiftController");

const createShift = async (req, res) => {
  const { workingDay, device, shiftName, startTime, endTime, shiftSchedule } =
    req.body;
  try {
    const shift = new shiftModel({
      workingDay,
      shiftName,
      device: device,
      startTime: startTime,
      endTime: endTime,
      shiftSchedule,
    });
    await shift.save();

    res.status(201).json({ message: "Shift Created Successfully", shift });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something went wrong", e });
  }
};

const getEligibleEmpForShiftById = async (req, res) => {
  const { shiftId } = req.params;
  try {
    if (shiftId === "undefined") {
      return res.status(400).json({
        success: false,
        message: "Shift Not Found.",
      });
    }

    // Get all employees who are already assigned to any shift
    const allShifts = await shiftModel.find({
      _id: { $ne: mongoose.Types.ObjectId(shiftId) },
      'assignedTo': { $exists: true, $ne: [] }
    }).select('assignedTo.userSn');

    // Extract all employee numbers that already have a shift assigned
    const assignedEmployeeSns = [];
    allShifts.forEach(shift => {
      shift.assignedTo.forEach(emp => {
        if (emp.userSn && !assignedEmployeeSns.includes(emp.userSn)) {
          assignedEmployeeSns.push(emp.userSn);
        }
      });
    });

    // Find employees who don't have any shift assigned
    const employees = await Employee.find({
      employeeNumber: { $nin: assignedEmployeeSns },
      status: "working"
    }).select("employeeName employeeNumber");

    const transformedEmployees = employees.map((employee) => ({
      label: employee.employeeName,
      value: employee.employeeNumber,
    }));

    return res.status(200).json({
      success: true,
      data: transformedEmployees,
      message: "Employees without any shift assigned fetched successfully.",
    });
  } catch (e) {
    Logger.printError(e, req);
    console.error(e);
    return res.status(500).json({
      success: false,
      message: "Error fetching eligible employees",
      error: e.message
    });
  }
};

const getShiftMappingData = async (req, res) => {
  try {
    const pipeline = [
      {
        $unwind: {
          path: "$assignedTo",
          // preserveNullAndEmptyArrays: true,
        },
      },
      {
        $addFields: {
          userSn: "$assignedTo.userSn",
          employeeName: "$assignedTo.employeeName",
        },
      },
      {
        $project: {
          id: "$userSn",
          employeeName: "$employeeName",
          shiftName: "$shiftName",
          shiftId: "$_id",
        },
      },
    ];
    const shiftmappingdata = await shiftModel.aggregate(pipeline).exec();
    return res.status(200).json({
      success: "true",
      data: shiftmappingdata,
      message: "Shift mapping date fetched successfull.",
    });
  } catch (error) {
    console.log(error);
    return res.status(400).json({
      success: "false",
      message: "INternal Server Error",
    });
  }
};

const getShiftData = async (req, res) => {
  try {
    const pipeline = [
      {
        $lookup: {
          from: "devicemanagers",
          localField: "device",
          foreignField: "_id",
          as: "deviceManagers",
        },
      },
      {
        $addFields: {
          device: {
            $map: {
              input: "$deviceManagers",
              as: "deviceManager",
              in: "$$deviceManager.deviceName",
            },
          },
        },
      },
      {
        $sort: {
          createdAt: -1,
        },
      },
      {
        $project: {
          _id: 1,
          device: 1,
          shiftName: 1,
          startTime: 1,
          endTime: 1,
          workingDay: 1,
          shiftSchedule: 1,
          createdAt: 1,
        },
      },
    ];
    const shift = await shiftModel.aggregate(pipeline).exec();
    const Count = await shiftModel.countDocuments({});
    if (Count === 0) {
      return res.status(404).json({ message: "Shift Not Found" });
    }
    return res.status(200).json({ success: true, shift, Count });
  } catch (e) {
    Logger.printError(e, req);
    return res.status(400).json({ message: "Something went wrong", e });
  }
};

const assignShift = async (req, res) => {
  const { shiftId } = req.params;
  const { assignTo } = req.body;
  const shifts = await shiftModel.findById(shiftId);

  if (!shifts) {
    return res.status(500).json({ message: "Shift Not Found" });
  }

  if (assignTo.length === 0) {
    return res.status(404).json({ message: "Please Assign Employee Id" });
  }

  for (const userSn of assignTo) {
    // Validate userSn before querying database
    if (
      !userSn ||
      userSn === "undefined" ||
      userSn === "null" ||
      userSn === ""
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee number provided",
        details: `Received invalid employee number: ${userSn}`,
      });
    }

    // Convert to number and validate
    const employeeNumber = Number(userSn);
    if (isNaN(employeeNumber)) {
      return res.status(400).json({
        success: false,
        message: "Invalid employee number format",
        details: `Expected a numeric value, received: ${userSn}`,
      });
    }

    const employee = await Employee.findOne({ employeeNumber });
    if (!employee) {
      return res.status(404).json({
        success: false,
        message: "Employee not found",
        details: `No employee found with number: ${employeeNumber}`,
      });
    }

    const alreadyAssigned = shifts.assignedTo.some(
      (assignedEmployee) => assignedEmployee.userSn === employee.employeeNumber
    );

    if (!alreadyAssigned) {
      shifts.assignedTo.push({
        userSn,
        employeeName: employee.employeeName,
      });
    }

    await shiftModel.updateMany(
      { _id: { $ne: shiftId } },
      { $pull: { assignedTo: { userSn: userSn } } }
    );
  }

  await shifts.save();
  res.json({ message: "Shift Assign Successfully", success: true });
};

const deleteEmployeeShift = async (req, res) => {
  const { shiftId } = req.params;
  try {
    const shift = await shiftModel.findById(shiftId);
    if (!shift) {
      return res.status(404).json({ message: "shift Not Found" });
    }

    const deletedShift = await shiftModel.findByIdAndDelete(shiftId);
    res.status(200).json({ message: "Shift Deleted", deletedShift });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};

const deleteIndividualShift = async (req, res) => {
  const { userSn } = req.query;
  const { shiftId } = req.params;
  try {
    const shift = await shiftModel.findById(mongoose.Types.ObjectId(shiftId));
    if (!shift) {
      return res.status(404).json({
        success: false,
        error: "Shift not found.",
      });
    }

    await shiftModel.updateOne(
      { _id: shiftId },
      { $pull: { assignedTo: { userSn: userSn } } }
    );

    res.status(200).json({
      success: true,
      message: `Employee: ${userSn} removed from ${shift?.shiftName}`,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};

const deleteShift = async (req, res) => {
  const { shiftId } = req.params;
  try {
    const shift = await shiftModel.findById(shiftId);
    if (!shift) {
      return res.status(404).json({ message: "shift Not Found" });
    }

    const deletedShift = await shiftModel.findByIdAndDelete(shiftId);

    res.status(200).json({ message: "Shift deleted success", deletedShift });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};

const getShiftById = async (req, res) => {
  const { shiftId } = req.params;
  try {
    const shift = await shiftModel.findById({ _id: shiftId });
    res.status(200).json(shift);
  } catch (error) {
    Logger.printError(error, req);
  }
};

const updateShift = async (req, res) => {
  const { id } = req.params;
  const { workingDay, device, shiftName, startTime, endTime, shiftSchedule } =
    req.body;
  try {
    const shift = await shiftModel.findByIdAndUpdate(
      id,
      {
        workingDay,
        shiftName,
        device,
        startTime: startTime,
        endTime: endTime,
        shiftSchedule,
      },
      {
        new: true,
      }
    );
    if (!shift) {
      return res.status(404).json({ message: "Shift Not Found" });
    }
    res.status(200).json({ message: "shift Update Successfully", shift });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json(error);
  }
};

const getAssignableDevice = async (req, res) => {
  try {
    const pipeline = [
      {
        $project: {
          _id: 0,
          label: "$deviceName",
          value: "$_id",
        },
      },
    ];

    const data = await Device.aggregate(pipeline).exec();
    res.status(200).json({
      success: true,
      data: data,
      message: "filteroption fetched successfull",
    });
  } catch (error) {
    res.status(500).json(error);
    console.log(error);
  }
};

module.exports = {
  createShift,
  getShiftData,
  assignShift,
  getShiftById,
  updateShift,
  deleteEmployeeShift,
  deleteIndividualShift,
  deleteShift,
  getEligibleEmpForShiftById,
  getShiftMappingData,
  getAssignableDevice,
};
