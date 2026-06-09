const express = require("express");
const router = express.Router();

const {
  createSurveyResponseForm,
  getAllSurveyResponseForm,
  getSurveyResponseFormById,
  updateSurveyResponseForm,
  deleteSurveyResponseForm,
  getSurveyResponseByEmployee,
  getSurveyResponsesByFormId,
  getSurveyResponse,
} = require("../../controller/Survey/SurveyResponseController");

router.post("/", createSurveyResponseForm);
router.get("/", getAllSurveyResponseForm);
router.get("/surveyResponseByEmployee/:id", getSurveyResponseByEmployee);
router.get("/surveyResponseByFormId/:id", getSurveyResponsesByFormId);
router.get("/getSurveyResponse/:id", getSurveyResponse);
router.get("/:id", getSurveyResponseFormById);
router.put("/:id", updateSurveyResponseForm);
router.delete("/:id", deleteSurveyResponseForm);
module.exports = router;
