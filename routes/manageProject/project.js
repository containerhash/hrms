const express = require("express");
const router = express.Router();

const {
  createProject,
  getProject,
  assignProject,
  getProjectTeams,
  deleteProject,
  deleteEmployeeFromProject,
  updateProject,
  updateAssignedProjectNotes,
} = require("../../controller/manageProject/project");

router.post("/", createProject);
router.get("/", getProject);
router.post("/assignProject", assignProject);
router.get("/getProjectTeams", getProjectTeams);
router.delete("/:projectId", deleteProject);
router.delete("/:projectName/:employeeId", deleteEmployeeFromProject);
router.patch("/:projectId", updateProject);
router.patch("/updateNotes/:employeeNumber", updateAssignedProjectNotes);

module.exports = router;
