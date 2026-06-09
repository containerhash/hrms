const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const surveySchema = new Schema(
  {
    jsonResponse: {
      type: String,
      required: true,
    },
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
    },
    formId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "SurveyTemplate",
      required: true,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

const Survey = mongoose.model("SurveyResponse", surveySchema);
module.exports = Survey;
