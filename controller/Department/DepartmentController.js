const departmentModel = require("../../model/Department/Department");
const { Employee } = require("../../model/Employee/Employee");
const Logger = require("./../../../logger")("departmentcontroller.js");
const { conflictResponse } = require("./../../Utils/response/reponse.utils");

const createDepartment = async (req, res) => {
  try {
    const { departmentName } = req.body;

    const departmentFilter = {};
    if (departmentName) {
      departmentFilter.departmentName = {
        $regex: new RegExp(departmentName, "i"),
      };
    }

    const checkDepartment = await departmentModel.findOne(departmentFilter);

    if (checkDepartment) {
      return conflictResponse(
        res,
        "A department with the same name already exists"
      );
    }
    const department = new departmentModel(req.body);

    await department.save();
    res
      .status(201)
      .json({ success: true, message: "department Created", department });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ success: true, message: e });
  }
};

const getAllDepartment = async (req, res) => {
  try {
    const alldepartment = await departmentModel
      .find({})
      .populate("departmentHead", ["employeeName"])
      .populate("parentDepartment", ["departmentName"]);
    res
      .status(200)
      .json({ message: "department Fetched Successful", alldepartment });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getdepartmentById = async (req, res) => {
  const { id } = req.params;
  try {
    const department = await departmentModel.findById(id);
    res
      .status(200)
      .json({ message: "department Fetched Successful", department });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const deleteDepartment = async (req, res) => {
  const { id } = req.params;
  try {
    const employeesInDepartment = await Employee.find({ department: id });
    // Check if the employee is associated with a department
    if (employeesInDepartment.length > 0) {
      return res.status(400).json({
        message: "Cannot Delete Department associated with a Employee",
      });
    }
    await departmentModel.findByIdAndDelete(id);
    res.status(200).json({ message: "department Deleted Successfully" });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const updateDepartment = async (req, res) => {
  const { id } = req.params;
  try {
    const department = await departmentModel.findByIdAndUpdate(id, req.body, {
      new: true,
    });
    res.status(200).json({
      success: true,
      message: "department Updated Successfully",
      department,
    });
  } catch (e) {
    Logger.printError(e, req);
    res
      .status(400)
      .json({ success: false, message: "Something Went Wrong", e });
  }
};

module.exports = {
  createDepartment,
  getAllDepartment,
  getdepartmentById,
  updateDepartment,
  deleteDepartment,
};
