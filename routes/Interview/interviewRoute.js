const express = require("express");
const { isAdmin } = require("../../permissions");
const { verifyToken } = require("../../middleware/authentication");

// Import controllers
const {
  getCalendarEventsForMonth,
} = require("../../controller/GoogleCalendar/googleCalendarController");

const {
  saveCandidateAssessment,
  saveTechnicalSkills,
  saveFinalReview,
  getTechnicalSkillsByApplicant,
  getFinalReviewByApplicant,
  getCandidateAssessmentByApplicant,
  getFeedbackByInterview,
} = require("../../controller/Interview/interviewFeedbackController");

const {
  createInterview,
  getAllInterviews,
  getInterviewById,
  updateInterview,
  deleteInterview,
  sendManualReminder,
  getInterviewsByInterviewer,
} = require("../../controller/Interview/interviewController");

const {
  createPredefinedQuestions,
  getPredefinedQuestionsById,
  updatePredefinedQuestions,
  deletePredefinedQuestions,
} = require("../../controller/Interview/predefinedQuestionsController");

const {
  createAdminNotes,
  getAdminNotesByInterview,
  updateAdminNotes,
  deleteAdminNotes,
} = require("../../controller/Interview/adminNotesController");

const {
  createQuestionTemplate,
  getAllQuestionTemplates,
  getTemplatesByRound,
  updateQuestionTemplate,
  deleteQuestionTemplate,
} = require("../../controller/Interview/quesTemplateController");

const {
  createInterviewType,
  listInterviewTypes,
  setInterviewTypeActive,
  deleteInterviewType,
} = require("../../controller/Interview/interviewTypeController");

const router = express.Router();

// ======================
// Google Calendar Routes
// ======================
router
  .route("/get-calendar-events")
  .get(verifyToken, isAdmin, getCalendarEventsForMonth);


// ======================
// Interview Type Routes (Admin)
// ======================
router
  .route("/types")
  .post(verifyToken, isAdmin, createInterviewType)
  .get(verifyToken, isAdmin, listInterviewTypes);

router
  .route("/types/:id/active")
  .put(verifyToken, isAdmin, setInterviewTypeActive);

router
  .route("/types/:id")
  .delete(verifyToken, isAdmin, deleteInterviewType);

// ======================
// Interview Routes
// ======================
router
  .route("/")
  .post(verifyToken, isAdmin, createInterview)
  .get(verifyToken, isAdmin, getAllInterviews);

router
  .route("/interviewer/:interviewerId")
  .get(verifyToken, getInterviewsByInterviewer);

router
  .route("/send-reminder/:id")
  .post(verifyToken, isAdmin, sendManualReminder);



// ======================
// Predefined Questions Routes
// ======================
router
  .route("/predefined-questions/:id")
  .post(verifyToken, isAdmin, createPredefinedQuestions)
  .get(verifyToken, isAdmin, getPredefinedQuestionsById)
  .put(verifyToken, isAdmin, updatePredefinedQuestions)
  .delete(verifyToken, isAdmin, deletePredefinedQuestions);

// ======================
// Question Templates Routes
// ======================
router
  .route("/templates")
  .post(verifyToken, createQuestionTemplate)
  .get(verifyToken, getAllQuestionTemplates);

router
  .route("/templates/:id")
  .put(verifyToken, updateQuestionTemplate)
  .delete(verifyToken, deleteQuestionTemplate);

// ======================
// Admin Notes Routes
// ======================
router
  .route("/admin-notes/:id")
  .post(verifyToken, isAdmin, createAdminNotes)
  .get(verifyToken, getAdminNotesByInterview)
  .put(verifyToken, isAdmin, updateAdminNotes)
  .delete(verifyToken, isAdmin, deleteAdminNotes);

// ======================
// Interview Discussion / Comments Routes
// ======================
const {
  createComment,
  getCommentsByInterview,
  markCommentsAsSeen,
} = require("../../controller/Interview/discussionController");

router
  .route("/discussions")
  .post(verifyToken, createComment);

router
  .route("/discussions/:interviewId")
  .get(verifyToken, getCommentsByInterview);

router
  .route("/discussions/:interviewId/seen")
  .post(verifyToken, markCommentsAsSeen);


// ======================
// Interview Feedback Routes
// ======================
router
  .route("/feedback/candidate-assessment")
  .post(verifyToken, saveCandidateAssessment);
router
  .route("/feedback/candidate-assessment/:applicantId")
  .get(verifyToken, getCandidateAssessmentByApplicant);

router
  .route("/feedback/technical-skills")
  .post(verifyToken, saveTechnicalSkills);

router
  .route("/feedback/technical-skills/:applicantId")
  .get(verifyToken, getTechnicalSkillsByApplicant);

router.route("/feedback/final-review").post(verifyToken, saveFinalReview);

router
  .route("/feedback/final-review/:applicantId")
  .get(verifyToken, getFinalReviewByApplicant);
router
  .route("/feedback/:interviewId/:interviewerId")
  .get(verifyToken, getFeedbackByInterview);




router
  .route("/:id")
  .get(verifyToken, isAdmin, getInterviewById)
  .put(verifyToken, isAdmin, updateInterview)
  .delete(verifyToken, isAdmin, deleteInterview);

module.exports = router;

