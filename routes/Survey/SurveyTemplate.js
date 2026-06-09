const express = require("express");
const router = express.Router();

const {
  createSurveyTemplateForm,
  getAllSurveyTemplateForm,
  updateSurveyTemplateForm,
  deleteSurveyTemplateForm,
  getSurveyTemplateFormById,
  assignEmployeeToSurveyTemplate,
  getSurveyTemplateByEmployee,
} = require("../../controller/Survey/SurveyTemplateController");

router.post("/", createSurveyTemplateForm);
router.get("/", getAllSurveyTemplateForm);
router.get("/surveyTemplateByEmployee", getSurveyTemplateByEmployee);
router.get("/:id", getSurveyTemplateFormById);
router.put("/:id", updateSurveyTemplateForm);
router.put("/assignEmployee/:id", assignEmployeeToSurveyTemplate);
router.delete("/:id", deleteSurveyTemplateForm);

module.exports = router;
