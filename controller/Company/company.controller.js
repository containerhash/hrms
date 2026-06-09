const CompanyModel = require("../../model/Company/Company");
const { Project } = require("../../model/manageProject/project");
const { Employee } = require("../../model/Employee/Employee");
const Logger = require("./../../../logger")("company.controller.js");

const createCompany = async (req, res) => {
  try {
    const newPerks = new CompanyModel(req.body);
    await newPerks.save();
    res
      .status(201)
      .json({ message: "Company created successully!", data: newPerks });
  } catch (e) {
    Logger.printError(e, req);
    res.status(500).json({ message: "Someting went wrong!" });
  }
};

const getDetails = async (req, res) => {
  try {
    const details = await CompanyModel.find();
    res.status(200).json({
      message: "Compnay details Fetched Successful",
      data: { company: details },
    });
  } catch (e) {
    Logger.printError(e, req);

    res.status(500).json({ message: "Something Went Wrong" });
  }
};

const deleteCompany = async (req, res) => {
  const { id } = req.params;
  try {
    const exists = await CompanyModel.findByIdAndDelete(id);
    if (!exists) {
      return res.status(404).json({ message: "Invalid Id" });
    }
    res.status(200).json({ message: "Company Deleted Successfully" });
  } catch (e) {
    Logger.printError(e, req);

    res.status(500).json({ message: "Something Went Wrong" });
  }
};

const updateDetails = async (req, res) => {
  const { handbook, ...rest } = req.body;
  let payload = { $set: rest };
  const { id } = req.params;
  if (handbook) {
    payload = { ...payload, $push: { handbook } };
  }
  try {
    const updated = await CompanyModel.findByIdAndUpdate(id, payload, {
      new: true,
    });
    if (!updated) {
      return res.status(404).json({ error: "Invalid Id" });
    }
    res
      .status(200)
      .json({ message: "Company Updated Successfully", data: updated });
  } catch (e) {
    Logger.printError(e, req);

    res.status(500).json({ message: "Something Went Wrong" });
  }
};

const deleteHandbook = async (req, res) => {
  const { id, handbookId } = req.params;
  try {
    await CompanyModel.findByIdAndUpdate(
      id,
      {
        $pull: { handbook: { _id: handbookId } },
      },
      { new: true }
    );
    res.status(204).json({
      message: "Handbook removed successufl!",
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Something went wrong!" });
  }
};

const getStats = async (req, res) => {
  const project = await Project.count();
  const employee = await Employee.count();
  res.status(200).json({
    message: "Get stats",
    data: { teams: project, employee, partTime: 5, contingent: 5 },
  });
};

module.exports = {
  createCompany,
  getDetails,
  deleteCompany,
  updateDetails,
  deleteHandbook,
  getStats,
};
