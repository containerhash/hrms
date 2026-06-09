const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const surveySchema = new Schema(
  {
    formName: {
      type: String,
      required: true,
    },
    jsonTemplate: {
      type: Object,
      required: true,
    },
    employees: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "Employee",
        required: false,
      },
    ],
    isPublished: {
      type: Boolean,
      default: false,
    },
    isDeleted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

const Survey = mongoose.model("SurveyTemplate", surveySchema);
module.exports = Survey;
