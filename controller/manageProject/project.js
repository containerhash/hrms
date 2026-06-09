const { Employee } = require("../../model/Employee/Employee");
const { Project } = require("../../model/manageProject/project");
const Logger = require("./../../../logger")(
  "controller/manageproject/project.js"
);
const moongose = require("mongoose");
const { conflictResponse } = require("./../../Utils/response/reponse.utils");
const { checkDuplicateFields } = require("./../../Utils/helperfunction");
const {
  EmployeeHistoryModel,
} = require("../../model/Employee/EmployeeHistory");
// Add a new project
const createProject = async (req, res) => {
  try {
    const { name, manager } = req.body;
    if (!name) {
      res
        .status(400)
        .json({ success: false, message: "Please Enter a valid Project Name" });
    }
    const filter = {
      name: new RegExp(name, "i"),
    };

    const existingProject = await checkDuplicateFields(Project, filter);

    if (existingProject) {
      return conflictResponse(
        res,
        "A project with the same name already exists"
      );
    }
    if (!manager) {
      return res
        .status(400)
        .json({ success: false, message: "Manager Fields is Required " });
    }

    const checkmanager = await Employee.findOne(
      moongose.Types.ObjectId(manager)
    );

    if (!checkmanager) {
      return res
        .status(400)
        .json({ success: false, message: "Please Enter a valid Manager Name" });
    }

    const newProject = await Project.create(req.body);

    res.status(201).json({
      newProject,
      success: true,
      message: "Project Created Successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "Internal Server Error", error });
  }
};

// Get all projects
const getProject = async (req, res) => {
  try {
    const projects = await Project.find().populate("manager", ["employeeName"]);
    res.status(200).json({ projects, success: true });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "Internal Server Error", error });
  }
};

const assignProject = async (req, res) => {
  try {
    const { projectName, employeeName, effectiveDate } = req.body;

    const project = await Project.findById(projectName);
    if (!project) {
      return res
        .status(404)
        .json({ success: false, message: "Project not found" });
    }

    const employee = await Employee.findById(employeeName);
    if (!employee) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found" });
    }
    employee.project = projectName;
    await employee.save();
    await EmployeeHistoryModel.create({
      employee: employee._id,
      eventType: "PROJECT_CHANGED",
      project: project._id,
      designation: employee.designation,
      remarks: `Assigned to Project ${project.name}.`,
      employeeStatus: employee.status,
      effectiveDate: effectiveDate,
    });

    res.status(200).json({
      success: true,
      message: "Employee assigned to project successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "Internal Server Error", error });
  }
};

const getProjectTeams = async (req, res) => {
  try {
    const { projectName } = req.query;

    // Find the project with the given name
    const project = await Project.findOne({ name: projectName });

    if (!project) {
      return res
        .status(404)
        .json({ success: false, message: "Project not found" });
    }

    // Find all employees who are assigned to the given project
    const employeesWithAssignedProject = await Employee.find({
      "project.name": projectName,
    });

    // Extract the team members' names from the assigned project
    const teamMembers = employeesWithAssignedProject.map((employee) => ({
      employeeId: employee.employeeNumber,
      employeeName: employee.employeeName,
      employeeEmail: employee.email,
      teamMemberNames: employee.project.name,
      assignNotes: employee.project.notes || "No notes assigned",
      // projectNotes: project.notes,
    }));

    res.status(200).json({ teamMembers, success: true });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "Internal Server Error", error });
  }
};

const deleteProject = async (req, res) => {
  try {
    const { projectId } = req.params;

    // Check if the project exists
    const project = await Project.findById(projectId);
    if (!project) {
      return res
        .status(404)
        .json({ success: false, message: "Project not found" });
    }

    // Find all employees who are assigned to the given project
    const employeesWithAssignedProject = await Employee.find({
      "project.name": project.name,
    });

    // Remove the project from each employee's assignment
    await Promise.all(
      employeesWithAssignedProject.map(async (employee) => {
        employee.project = null;
        await employee.save();
      })
    );

    // Delete the project from the database
    await Project.deleteOne({ _id: projectId });

    res
      .status(200)
      .json({ success: true, message: "Project deleted successfully" });
  } catch (error) {
    console.log(error);
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "Internal Server Error", error });
  }
};

const deleteEmployeeFromProject = async (req, res) => {
  try {
    const { projectName, employeeId } = req.params;

    // Find the project with the given name
    const project = await Project.findOne({ name: projectName });
    if (!project) {
      return res
        .status(404)
        .json({ success: false, message: "Project not found" });
    }

    // Find the employee with the given name who is assigned to the project
    const employee = await Employee.findOne({
      employeeNumber: employeeId,
      "project.name": projectName,
    });

    if (!employee) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found in the project" });
    }

    // Remove the project assignment from the employee
    employee.project = null;
    await employee.save();

    res
      .status(200)
      .json({ success: true, message: "Employee removed from the project" });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "Internal Server Error", error });
  }
};

const updateProject = async (req, res) => {
  const { projectId } = req.params;
  // const { name } = req.body;
  try {
    const existingProject = await Project.findById(projectId);
    if (!existingProject) {
      return res
        .status(404)
        .json({ success: false, message: "Project Not Found" });
    }
    // if (name) {
    //   const filter = {
    //     name: name,
    //   };

    //   const existingName = await checkDuplicateFields(Project, filter);
    //   if (existingName) {
    //     return conflictResponse(
    //       res,
    //       "A project with the same name already exists"
    //     );
    //   }
    // }

    const project = await Project.findByIdAndUpdate(projectId, req.body, {
      new: true,
    });

    res.status(201).json({
      project,
      success: true,
      message: "Project Updated successfully!",
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "Internal Server Error", error });
  }
};

const updateAssignedProjectNotes = async (req, res) => {
  const { employeeNumber } = req.params;
  const { projectName, notes } = req.body;

  try {
    // Check if the project exists
    const project = await Project.findOne({ name: projectName });
    if (!project) {
      return res
        .status(404)
        .json({ success: false, message: "Project not found" });
    }

    // Find the employee by their ID
    const employee = await Employee.findOne({ employeeNumber });
    if (!employee) {
      return res
        .status(404)
        .json({ success: false, message: "Employee not found" });
    }

    // employee.project.notes = notes;
    // await employee.save();
    // Update the employee's project field with the new assignment
    employee.project = {
      name: project.name,
      notes,
    };

    await employee.save();

    res
      .status(200)
      .json({ success: true, message: "Assigned notes updated successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "Internal Server Error", error });
  }
};

module.exports = {
  createProject,
  getProject,
  assignProject,
  getProjectTeams,
  deleteProject,
  deleteEmployeeFromProject,
  updateProject,
  updateAssignedProjectNotes,
};
