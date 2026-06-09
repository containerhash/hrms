const logger = require("../../../logger")("wfhgroupcontroller.js");
const { default: mongoose } = require("mongoose");
const WFHGroupRepository = require("../../model/WFH/wfhgroup");
const { thisyear, thismonth } = require("../../Utils/dateUtils");
const Employee = require("../../model/Employee/Employee");
const NepaliDate = require("nepali-date-converter");

const computeWfhBalance = (wfhInfo, applicableToObject) => {
  const maximumDaysAllowed = wfhInfo.maximumDaysAllowed;
  const wfhDaysUsed = applicableToObject[0]?.wfhdayused || [];
  const assignmentType = applicableToObject[0]?.assignmentType;
  const endDate = applicableToObject[0]?.endDate;

  const latestYear =
    wfhDaysUsed.length > 0
      ? Math.max(...wfhDaysUsed.map((item) => item.year || 0))
      : new NepaliDate().getYear();

  const monthlyUsage = [...wfhDaysUsed]
    .filter((item) => item.year === latestYear)
    .sort((a, b) => {
      const dateA = new Date(a.dates?.[0] || 0);
      const dateB = new Date(b.dates?.[0] || 0);
      return dateB.getTime() - dateA.getTime();
    });

  const relevantMonthData = monthlyUsage[0] || {};
  const daysUsed = relevantMonthData?.days || 0;

  let remaining;
  let quotaType = 'fixed';

  if (assignmentType === 'date_based' && endDate) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const end = new Date(endDate);
    end.setHours(0, 0, 0, 0);
    
    const diffTime = end - today;
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    remaining = Math.max(0, diffDays);
    quotaType = 'calculated';
  } else {
    remaining = Math.max(0, maximumDaysAllowed - daysUsed);
  }

  return {
    maximumDaysAllowed,
    daysUsed,
    remaining,
    currentNepaliYear: latestYear,
    asOfMonth: relevantMonthData?.month,
    quotaType,
    endDate: endDate || null,
  };
};

const getWfhGroup = async (req, res) => {
  try {
    const wfh_group = await WFHGroupRepository.find({});

    // Remove wfhdayused from each applicableTo item
    const formattedGroups = wfh_group.map((group) => ({
      ...group.toObject(),
      applicableTo: group.applicableTo.map((item) => {
        const { wfhdayused, ...rest } = item.toObject();
        return rest;
      }),
    }));

    res.status(201).json({
      success: true,
      wfh_group: formattedGroups,
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

const getWfhGroupByID = async (req, res) => {
  const { wfh_group_id } = req.params;
  try {
    const wfh_group = await WFHGroupRepository.findById(wfh_group_id).populate({
      path: "applicableTo.employeeId",
      select: "employeeName employeeNumber",
    });

    res.status(201).json({
      success: true,
      wfh_group,
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

const NotAssignedEmployeeToWFHGROUP = async (req, res) => {
  try {
    // Get all WFH groups to find employees not in any group
    const allGroups = await WFHGroupRepository.find({}).select("applicableTo");
    
    // Collect all employee IDs that are in any WFH group
    const allGroupedEmployeeIds = [];
    allGroups.forEach(group => {
      if (group.applicableTo && group.applicableTo.length > 0) {
        group.applicableTo.forEach(emp => {
          if (emp.employeeId) {
            allGroupedEmployeeIds.push(emp.employeeId.toString());
          }
        });
      }
    });

    // Find employees who are not in any WFH group and are active
    const employees = await Employee.Employee.find({
      _id: { $nin: allGroupedEmployeeIds },
      status: "working"
    }).select("_id employeeName");

    res.status(200).json({
      success: true,
      message: "Data Fetched Successfully",
      data: employees,
    });
  } catch (error) {
    console.log(error, "error");
    res.status(400).json({ success: false, message: error.message });
  }
};

const addWfhGroup = async (req, res) => {
  try {
    const wfh_group = await WFHGroupRepository.create(req.body);
    res.status(201).json({
      success: true,
      message: "WFH Group added successfully",
      wfh_group,
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

const updateWfhGroupById = async (req, res) => {
  const { wfh_group_id } = req.params;
  const { wfh_group_name } = req.body;
  try {
    const wfh_group = await WFHGroupRepository.findByIdAndUpdate(
      wfh_group_id,
      { wfh_group_name },
      { new: true, fields: "wfh_group_name" }
    );

    res.status(201).json({
      success: true,
      message: "WFH  Group updated successfully",
      wfh_group,
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

const AssigneEmployeeByGroupId = async (req, res) => {
  const { wfh_group_id } = req.params;
  const { applicableTo, assignmentType = "regular", endDate } = req.body;

  if (!wfh_group_id) {
    return res
      .status(400)
      .json({ success: false, message: "WFH Group ID is required" });
  }

  if (!Array.isArray(applicableTo) || applicableTo.length === 0) {
    return res.status(400).json({
      success: false,
      message: "Applicable employees list is required",
    });
  }

  try {
    const wfhGroup = await WFHGroupRepository.findById(wfh_group_id);

    if (!wfhGroup) {
      return res
        .status(404)
        .json({ success: false, message: "WFH Group Not Found" });
    }

    // Check and remove employees from other groups
    for (const id of applicableTo) {
      const employeeId = mongoose.Types.ObjectId(id);

      // Find any other WFH group where the employee is assigned
      const otherGroup = await WFHGroupRepository.findOne({
        _id: { $ne: wfh_group_id },
        "applicableTo.employeeId": employeeId,
      });

      if (otherGroup) {
        // Remove employee from the other group
        await WFHGroupRepository.updateOne(
          { _id: otherGroup._id },
          { $pull: { applicableTo: { employeeId } } }
        );
      }
    }

    // Add employees to the current group
    const approvedEmployees = applicableTo.filter(
      (id) =>
        !wfhGroup.applicableTo.some((item) =>
          item.employeeId.equals(mongoose.Types.ObjectId(id))
        )
    );

    if (approvedEmployees.length === 0) {
      return res
        .status(400)
        .json({ success: false, message: "No new employees to add" });
    }

    // Validate endDate for date-based assignments
    if (assignmentType === "date_based" && !endDate) {
      return res.status(400).json({
        success: false,
        message: "End date is required for date-based assignments",
      });
    }

    // Ensure endDate is in the future for date-based assignments
    if (assignmentType === "date_based" && new Date(endDate) <= new Date()) {
      return res.status(400).json({
        success: false,
        message: "End date must be in the future",
      });
    }

    const applicableToData = approvedEmployees.map((id) => {
      const employeeData = {
        employeeId: mongoose.Types.ObjectId(id),
        assignmentType,
        wfhdayused: [{ year: thisyear, month: thismonth, days: 0 }],
      };

      // Add endDate only for date-based assignments
      if (assignmentType === "date_based") {
        employeeData.endDate = new Date(endDate);
      }

      return employeeData;
    });

    await WFHGroupRepository.findByIdAndUpdate(
      wfh_group_id,
      {
        $addToSet: {
          applicableTo: {
            $each: applicableToData,
          },
        },
      },
      { new: true }
    );

    res.status(200).json({
      success: true,
      message: "WFH Group updated successfully",
    });
  } catch (error) {
    console.error(error);
    res.status(500).json({ success: false, message: error.message });
  }
};

const deleteWfhGroupById = async (req, res) => {
  const { wfh_group_id } = req.params;
  try {
    const wfh_group = await WFHGroupRepository.findByIdAndDelete(wfh_group_id);
    if (!wfh_group) {
      throw new Error("WFH Group Not found");
    }
    res.status(201).json({
      success: true,
      message: "WFH Group removed successfully",
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};
const deleteIndividualfromWfhGroup = async (req, res) => {
  const { wfh_group_id, employee_id } = req.params;
  try {
    const wfh_group = await WFHGroupRepository.findById(wfh_group_id);
    if (!wfh_group) {
      throw new Error("WFH Group Not found");
    }
    const employee = wfh_group.applicableTo.filter(
      (item) => item.employeeId.toString() === employee_id
    );
    if (employee.length === 0) {
      throw new Error("Employee Not found in WFH Group");
    }
    await WFHGroupRepository.findByIdAndUpdate(
      mongoose.Types.ObjectId(wfh_group_id),
      {
        $pull: {
          applicableTo: {
            employeeId: mongoose.Types.ObjectId(employee_id),
          },
        },
      },
      { new: true }
    );
    res.status(201).json({
      success: true,
      message: "Employee removed from WFH Group",
    });
  } catch (error) {
    logger.printError(error, req);
    res.status(500).json({ success: false, error: error.message });
  }
};

const checkElibileEmployeeForWFH = async (req, res) => {
  try {
    const user = await Employee.Employee.findOne({ email: req.user.email });
    const employeeId = user._id;

    const wfh_group = await WFHGroupRepository.findOne({
      "applicableTo.employeeId": mongoose.Types.ObjectId(employeeId),
    }).lean();

    if (!wfh_group) {
      throw new Error("No WFH Group Found");
    }
    const { applicableTo, ...rest } = wfh_group;
    const applicableToObject = applicableTo.filter((item) =>
      item.employeeId.equals(mongoose.Types.ObjectId(employeeId))
    );

    const balance = computeWfhBalance(wfh_group, applicableToObject);

    res.status(200).json({
      success: true,
      message: "Employee is eligible for WFH",
      data: {
        ...rest,
        applicableTo: applicableToObject,
        balance,
      },
    });
  } catch (error) {
    res.status(403).json({ success: false, error: error.message });
  }
};

module.exports = {
  addWfhGroup,
  getWfhGroup,
  getWfhGroupByID,
  updateWfhGroupById,
  AssigneEmployeeByGroupId,
  deleteWfhGroupById,
  NotAssignedEmployeeToWFHGROUP,
  deleteIndividualfromWfhGroup,
  checkElibileEmployeeForWFH,
};
