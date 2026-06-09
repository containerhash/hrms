const { default: mongoose } = require("mongoose");
const SurveyResponseModel = require("../../model/Survey/SurveyResponse");
const Logger = require("../../../logger")("SurveyResponseController.js");

const createSurveyResponseForm = async (req, res) => {
  try {
    const SurveyResponseForm = new SurveyResponseModel(req.body);
    await SurveyResponseForm.save();
    res.status(201).json({
      message: "Survey Response Added Successful",
      SurveyResponseForm,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).send(e);
  }
};

const getAllSurveyResponseForm = async (req, res) => {
  try {
    const allSurveyResponseForm = await SurveyResponseModel.find({
      isDeleted: false,
    });
    res.status(200).json({
      message: "Survey Response Fetched Successful",
      allSurveyResponseForm,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getSurveyResponseFormById = async (req, res) => {
  const { id } = req.params;
  try {
    const SurveyResponseForm = await SurveyResponseModel.findById(id).populate(
      "employeeId",
      ["employeeName"]
    );
    res.status(200).json({
      message: "Survey Response Fetched Successful",
      SurveyResponseForm,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const deleteSurveyResponseForm = async (req, res) => {
  const { id } = req.params;
  try {
    await SurveyResponseModel.updateOne(
      { _id: id },
      { $set: { isDeleted: true } }
    );
    res.status(200).json({ message: "Survey Response Deleted Successfully" });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const updateSurveyResponseForm = async (req, res) => {
  const { id } = req.params;
  const { jsonResponse } = req.body;
  try {
    const filter = { _id: id }; // Specify the condition to find the document
    const update = { $set: { jsonResponse: jsonResponse } }; // Use $set to update a specific field

    const SurveyResponseForm = await SurveyResponseModel.updateOne(
      filter,
      update
    );

    res.status(200).json({
      message: "Survey Response Updated Successfully",
      SurveyResponseForm,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getSurveyResponseByEmployee = async (req, res) => {
  const { id: employee } = req.params;
  try {
    const emp = new mongoose.Types.ObjectId(employee);
    const SurveyResponseByEmployee = await SurveyResponseModel.find(
      { employeeId: emp },
      { employeeId: 0 }
    );

    res.status(200).json({
      message: "Response Fetched Successfully",
      SurveyResponseByEmployee,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

//get all responses fo a specific form with reference to SurveyTemplates collection
const getSurveyResponsesByFormId = async (req, res) => {
  try {
    const { id } = req.params;
    const { employeeName } = req.query;

    let aggregationPipeline = [
      {
        $match: { formId: mongoose.Types.ObjectId(id), isDeleted: false },
      },
      {
        $lookup: {
          from: "employees",
          localField: "employeeId",
          foreignField: "_id",
          as: "employee",
        },
      },
      {
        $unwind: "$employee",
      },
      {
        $project: {
          _id: 0,
          resId: "$_id", // Rename _id to resId
          employeeId: 1,
          formId: 1,
          createdAt: 1,
          updatedAt: 1,
          employeeName: "$employee.employeeName",
        },
      },
    ];

    if (employeeName && employeeName !== "undefined") {
      aggregationPipeline.push({
        $match: { employeeName: { $regex: employeeName, $options: "i" } },
      });
    }

    const responsesWithEmployeeName =
      await SurveyResponseModel.aggregate(aggregationPipeline);

    res.status(200).json(responsesWithEmployeeName);
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: err.message });
  }
};
const getSurveyResponse = async (req, res) => {
  const { id } = req.params;
  try {
    const data = await SurveyResponseModel.aggregate([
      {
        $match: {
          formId: mongoose.Types.ObjectId(id),
          isDeleted: false,
        },
      },
      {
        $lookup: {
          from: "surveytemplates",
          localField: "formId",
          foreignField: "_id",
          as: "formtemplate",
        },
      },
      { $unwind: "$formtemplate" },

      {
        $lookup: {
          from: "employees",
          localField: "employeeId",
          foreignField: "_id",
          as: "employee",
        },
      },
      { $unwind: "$employee" },
      {
        $project: {
          _id: 1,
          jsonResponse: 1,
          formName: "$formtemplate.formName",
          employeeName: "$employee.employeeName",
        },
      },
    ]);
    let formTitle;
    const regex = /-\d+"/g;
    const jsonFormData = data.map((item) => {
      const { employeeName, formName } = item;
      formTitle = formName;
      const jsonResponseObject = JSON.parse(
        item.jsonResponse.replace(regex, '"')
      );

      const modifiedObject = Object.fromEntries(
        Object.entries(jsonResponseObject).map(([key, value]) => [
          key,
          Array.isArray(value) ? value.join(", ") : value,
        ])
      );

      return { Employee: employeeName, ...modifiedObject };
    });

    res.status(200).json({ jsonFormData, formTitle });
  } catch (error) {
    Logger.printError(error, req);
    res.status(404).json({ error });
  }
};
module.exports = {
  createSurveyResponseForm,
  getAllSurveyResponseForm,
  getSurveyResponseFormById,
  updateSurveyResponseForm,
  deleteSurveyResponseForm,
  getSurveyResponseByEmployee,
  getSurveyResponsesByFormId,
  getSurveyResponse,
};
