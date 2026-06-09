const {
  createDevelopmentPlan,
  getDevelopmentPlan,
  updateDevelopmentPlan,
  deleteDevelopmentPlan,
  getDevelopmentPlanById,
  getDevelopmentPlanByUsers,
  updateUserMilestone,
  getCompetenciesNoteHistoryByUser,
} = require("../../controller/developmentPlan/developmentPlan");

const router = require("express").Router();
router.route("/").post(createDevelopmentPlan).get(getDevelopmentPlan);
router.route("/developmentUser").get(getDevelopmentPlanByUsers);
router.route("/:id/milestone").post(updateUserMilestone);
router.get("/notehistory/:id", getCompetenciesNoteHistoryByUser);
router
  .route("/:id")
  .put(updateDevelopmentPlan)
  .delete(deleteDevelopmentPlan)
  .get(getDevelopmentPlanById);
module.exports = router;
