const { JobRole } = require("../../model/competencies");
const Logger = require("./../../../logger")("jobRoleController.js");

const createJobRole = async (req, res) => {
  try {
    const data = await JobRole.create(req.body);
    res.status(200).json({ data, message: "Job Role Created Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: error.message });
  }
};

const getJobRoles = async (req, res) => {
  try {
    const data = await JobRole.find({});
    res.status(200).json({ data, success: true });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: error.message });
  }
};

const updateJobRole = async (req, res) => {
  const id = req.params.id;
  try {
    const data = await JobRole.findByIdAndUpdate(id, req.body, { new: true });
    if (!data) {
      return res.status(404).json({ message: "Job Role not found" });
    }
    res.status(200).json({ data, message: "Job Role Updated Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: error.message });
  }
};

const deleteJobRole = async (req, res) => {
  const id = req.params.id;
  try {
    const data = await JobRole.findByIdAndDelete(id);
    if (!data) {
      return res.status(404).json({ message: "Job Role not found" });
    }
    res.status(200).json({ data, message: "Job Role Deleted Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: error.message });
  }
};

module.exports = {
  createJobRole,
  getJobRoles,
  updateJobRole,
  deleteJobRole,
};
