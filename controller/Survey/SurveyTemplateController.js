const SurveyTemplateFormModel = require("../../model/Survey/SurveyTemplate");
const SurveyResponseModel = require("../../model/Survey/SurveyResponse");
var mongoose = require("mongoose");
const { Employee } = require("../../model/Employee/Employee");
const { sendAssignedSurveyEmail } = require("../../service/mailService");
const { convertToObjectId } = require("../../Utils");
const Logger = require("../../../logger")("SurveyTemplateController");
const createSurveyTemplateForm = async (req, res) => {
  try {
    const SurveyTemplateForm = new SurveyTemplateFormModel(req.body);
    await SurveyTemplateForm.save();
    console.log(SurveyTemplateForm, "surveyTemplateForm");
    res.status(201).json({
      sucess: true,
      message: "Survey Form Created Successful",
      SurveyTemplateForm,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(500).json({
      sucess: false,
      message: e.message,
    });
  }
};

const getAllSurveyTemplateForm = async (req, res) => {
  try {
    const { formName } = req.query;
    const allSurveyTemplateForm = await SurveyTemplateFormModel.aggregate([
      {
        $match: {
          formName: { $regex: new RegExp(formName, "i") },
          isDeleted: false,
        },
      },
      {
        $lookup: {
          from: "surveyresponses",
          localField: "_id",
          foreignField: "formId",
          as: "responses",
        },
      },
      {
        $addFields: {
          isEditable: { $gt: [{ $size: "$responses" }, 0] },
          responseCount: { $size: "$responses" },
        },
      },
      {
        $project: {
          responses: 0,
        },
      },
      {
        $sort: { createdAt: -1 },
      },
    ]);

    res.status(200).json({
      message: "Survey Form Fetched Successful",
      allSurveyTemplateForm,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getSurveyTemplateFormById = async (req, res) => {
  const { id } = req.params;
  try {
    const SurveyTemplateForm = await SurveyTemplateFormModel.findById(id);
    res
      .status(200)
      .json({ message: "Survey Form Fetched Successful", SurveyTemplateForm });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const deleteSurveyTemplateForm = async (req, res) => {
  const { id } = req.params;
  try {
    await SurveyTemplateFormModel.updateOne(
      { _id: id },
      { $set: { isDeleted: true } }
    );
    res.status(200).json({ message: "Survey Form Deleted Successfully" });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const updateSurveyTemplateForm = async (req, res) => {
  const { id } = req.params;
  const { jsonTemplate, formName } = req.body;
  try {
    const isFilledByEmployee = await SurveyResponseModel.find({ formId: id });

    if (isFilledByEmployee.length > 0) {
      res.status(400).json({
        message: "Survey Form Already Filled By Employee So You Cannot Edit",
      });
    }
    const filter = { _id: id }; // Specify the condition to find the document
    const update = { $set: { jsonTemplate: jsonTemplate, formName: formName } }; // Use $set to update a specific field

    const SurveyTemplateForm = await SurveyTemplateFormModel.updateOne(
      filter,
      update
    );

    res.status(200).json({
      message: "Survey Form Updated Successfully",
      SurveyTemplateForm,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const assignEmployeeToSurveyTemplate = async (req, res) => {
  const { id } = req.params;
  const { employees } = req.body;
  try {
    const filter = { _id: id }; // Specify the condition to find the document
    // const update = { $addToSet: { employees: employees } }; // Use $set to update a specific field
    const update = { $set: { employees } };

    const surveyTemplate = await SurveyTemplateFormModel.findById(
      convertToObjectId(id)
    );

    const newAssignedEmp = employees.filter(
      (empId) => !surveyTemplate?.employees.includes(empId)
    );

    const SurveyTemplateForm = await SurveyTemplateFormModel.updateOne(
      filter,
      update
    );

    const sendingEmail = newAssignedEmp.map(async (empId) => {
      const employee = await Employee.findById(convertToObjectId(empId));

      if (!employee) {
        throw new Error("Employee not found");
      }

      const { employeeName, email } = employee;
      const { formName } = surveyTemplate;

      const assignedSurveyEmailModel = {
        name: employeeName,
        surveyName: formName,
        email,
      };

      await sendAssignedSurveyEmail(assignedSurveyEmailModel);
    });

    // Wait for all emails to be sent
    await Promise.all(sendingEmail);

    res.status(200).json({
      message: "Employee Assigned To Survey Successfully",
      SurveyTemplateForm,
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getSurveyTemplateByEmployee = async (req, res) => {
  const { employee, formName } = req.query;

  try {
    const emp = new mongoose.Types.ObjectId(employee);
    const SurveyTemplateByEmployee = await SurveyTemplateFormModel.aggregate([
      {
        $match: {
          employees: emp,
          formName: { $regex: new RegExp(formName, "i") },
          isDeleted: false,
        },
      },
      {
        $lookup: {
          from: "surveyresponses",
          localField: "_id",
          foreignField: "formId",
          as: "responses",
        },
      },
      {
        $addFields: {
          isEdited: {
            $cond: {
              if: {
                $gt: [
                  {
                    $size: {
                      $filter: {
                        input: "$responses",
                        as: "response",
                        cond: { $eq: ["$$response.employeeId", emp] },
                      },
                    },
                  },
                  0,
                ],
              },
              then: true,
              else: false,
            },
          },
        },
      },
      {
        $project: {
          employees: 0,
          responses: 0,
        },
      },
      {
        $sort: { createdAt: -1 },
      },
    ]);

    res.status(200).json({
      message: "Survey Forms Fetched Successfully for Employee",
      SurveyTemplateByEmployee,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(400).json({ message: "Something Went Wrong", error });
  }
};

module.exports = {
  createSurveyTemplateForm,
  getAllSurveyTemplateForm,
  getSurveyTemplateFormById,
  updateSurveyTemplateForm,
  deleteSurveyTemplateForm,
  assignEmployeeToSurveyTemplate,
  getSurveyTemplateByEmployee,
};
