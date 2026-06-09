const { convertToObjectId } = require("../../Utils");
const { Employee } = require("../../model/Employee/Employee");
const { Competencies } = require("../../model/competencies");
const {
  DevelopmentPlan,
} = require("../../model/developmentPlan/developmentPlan");
const {
  sendAssignedDevelopmentPlanEmail,
} = require("../../service/mailService");
const Logger = require("./../../../logger")("Controller/developmentPlan.js");

const createDevelopmentPlan = async (req, res) => {
  try {
    const { competencie, assignTo, description, date, mileStone, createdBy } =
      req.body;

    if (!assignTo || !Array.isArray(assignTo) || assignTo.length === 0) {
      return res.status(400).json({ message: "assignTo is required" });
    }

    const developmentPlans = assignTo.map((employeeId) => ({
      competencie,
      assignTo: employeeId,
      description,
      date,
      mileStone,
      createdBy,
    }));

    const savedDevelopmentPlan =
      await DevelopmentPlan.insertMany(developmentPlans);

    await Promise.all(
      savedDevelopmentPlan.map(async (plan) => {
        const { competencie, assignTo } = plan;

        const [employee, competency] = await Promise.all([
          Employee.findById(convertToObjectId(assignTo)),
          competencie
            ? Competencies.findById(convertToObjectId(competencie))
            : Promise.resolve(null),
        ]);

        if (!employee || !competency) {
          throw new Error("Employee or Competency not found");
        }

        const { employeeName, email } = employee;
        const { title } = competency;

        const assignedDevelopmentPlanEmailModel = {
          name: employeeName,
          developmentPlanName: title,
          email,
        };

        await sendAssignedDevelopmentPlanEmail(
          assignedDevelopmentPlanEmailModel
        );
      })
    );

    res.status(200).json({
      message: "Development Plan Saved Sucessfully",
      data: savedDevelopmentPlan,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const getDevelopmentPlan = async (req, res) => {
  try {
    const data = await DevelopmentPlan.find({})
      .populate("competencie", ["title"])
      .populate("assignTo", ["employeeName"])
      .populate("createdBy", ["employeeName"]);
    res.status(200).json({ data, success: true });
  } catch (error) {
    Logger.printError(error, req);
    res.status(404).json({ error });
  }
};
const getDevelopmentPlanByUsers = async (req, res) => {
  const { employeeId } = req.query;
  try {
    const userDevelopmentPlan = await DevelopmentPlan.find({
      assignTo: convertToObjectId(employeeId),
    })
      .populate("competencie", ["title"])
      .populate("assignTo", ["employeeName"]);
    res.status(200).json({ userDevelopmentPlan, success: true });
  } catch (error) {
    Logger.printError(error, req);
    res.status(404).json({ error });
  }
};

const updateDevelopmentPlan = async (req, res) => {
  const { id } = req.params;

  try {
    let updateData = req.body;

    // Check if only note is provided, then add it using addToSet
    if (updateData.note && Object.keys(updateData).length === 1) {
      const data = await DevelopmentPlan.findByIdAndUpdate(
        id,
        { $addToSet: { note: updateData.note } },
        { new: true }
      );
      res.status(200).json({ data, message: "Note added to Development Plan" });
    } else {
      // Update all data from req.body
      const data = await DevelopmentPlan.findByIdAndUpdate(id, updateData, {
        new: true,
      });
      res
        .status(200)
        .json({ data, message: "Development Plan Updated Successfully" });
    }
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};

const updateUserMilestone = async (req, res) => {
  const { id } = req.params;
  const { status, mileStone } = req.body;

  try {
    // Update the status in ObjectiveSchema
    await DevelopmentPlan.findByIdAndUpdate(id, {
      $set: { status, mileStone },
    });

    res.status(200).json({ message: "Milestone Update successful" });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};
const deleteDevelopmentPlan = async (req, res) => {
  const id = req.params.id;
  try {
    const data = await DevelopmentPlan.findByIdAndDelete(id);
    res
      .status(200)
      .json({ data, message: "Development Plan Deleted Successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};

const getDevelopmentPlanById = async (req, res) => {
  const { id } = req.params;
  try {
    const developmentPlan = await DevelopmentPlan.findById(id)
      .populate("competencie", ["title"])
      .populate("assignTo", ["employeeName"])
      .populate("createdBy", ["employeeName"]);

    res
      .status(200)
      .json({ message: "DevelopmentPlan Fetched Successful", developmentPlan });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getCompetenciesNoteHistoryByUser = async (req, res) => {
  const { id } = req.params;
  try {
    const objId = convertToObjectId(id);
    const competenciesNote = await DevelopmentPlan.find(objId, {
      note: 1,
      _id: 0,
    }).sort({ createdAt: "desc" });
    res.status(200).json({
      message: "User Competency Note History Fetched Successfully",
      competenciesNote,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

module.exports = {
  createDevelopmentPlan,
  getDevelopmentPlan,
  updateDevelopmentPlan,
  deleteDevelopmentPlan,
  getDevelopmentPlanById,
  getDevelopmentPlanByUsers,
  updateUserMilestone,
  getCompetenciesNoteHistoryByUser,
};
