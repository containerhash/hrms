const express = require("express");
const router = express.Router();

const {
  createdesignation,
  getAlldesignation,
  getBaseDesignations,
  updatedesignation,
  deletedesignation,
  getdesignationById,
  assignDesignation,
  getDesignationsWithLevels,
  getDesignationsAssignedToEmployees,
} = require("../../controller/Designation/DesignationController");

router.post("/", createdesignation);
router.get("/", getAlldesignation);
router.get("/base", getBaseDesignations);
router.get("/with-levels", getDesignationsWithLevels);
router.get("/assigned-to-employees", getDesignationsAssignedToEmployees);
router.post("/assigndesignation", assignDesignation);
router.get("/:id", getdesignationById);
router.put("/:id", updatedesignation);
router.delete("/:id", deletedesignation);
module.exports = router;
