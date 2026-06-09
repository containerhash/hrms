const {
  getCompetencies,
  createCompetencies,
  updateCompetencies,
  deleteCompetencies,
  getCompetenciesByDepartmentsId,
  getCompetenciesByDesignation,
  assignCompetency,
  unassignCompetency,
} = require("../../controller/competencies");

const {
  createCompetenciesCategory,
  updateCompetenciesCategory,
  deleteCompetenciesCategory,
  getCompetenciesCategory,
} = require("../../controller/competencies/competenciesCategory");

const {
  createJobRole,
  getJobRoles,
  updateJobRole,
  deleteJobRole,
} = require("../../controller/competencies/jobRoleController");

// Import competency status routes
const competencyStatusRoutes = require("./competencyStatus.routes");

const router = require("express").Router();

router.route("/").post(createCompetencies).get(getCompetencies);
router.route("/assign").post(assignCompetency);
router.route("/unassign").post(unassignCompetency);
router.route("/:id").delete(deleteCompetencies).patch(updateCompetencies);
router.route("/:id/department").get(getCompetenciesByDepartmentsId);
router.route("/designation/:designationId").get(getCompetenciesByDesignation);
router
  .route("/category")
  .post(createCompetenciesCategory)
  .get(getCompetenciesCategory);
router
  .route("/category/:id")
  .patch(updateCompetenciesCategory)
  .delete(deleteCompetenciesCategory);

router.route("/job-roles").post(createJobRole).get(getJobRoles);
router.route("/job-roles/:id").patch(updateJobRole).delete(deleteJobRole);

// Use competency status routes
router.use("/status", competencyStatusRoutes);

module.exports = router;
