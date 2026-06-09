const express = require("express");
const {
  addWfhGroup,
  getWfhGroup,
  updateWfhGroupById,
  AssigneEmployeeByGroupId,
  deleteWfhGroupById,
  NotAssignedEmployeeToWFHGROUP,
  getWfhGroupByID,
  deleteIndividualfromWfhGroup,
  checkElibileEmployeeForWFH,
} = require("../../controller/WFH/wfhgroup");
const router = express.Router();
router.get("/", getWfhGroup);
router.get("/checkEligible/", checkElibileEmployeeForWFH);

router.get("/:wfh_group_id", getWfhGroupByID);
router.get("/getEligibleEmp/:wfh_group_id", NotAssignedEmployeeToWFHGROUP);
router.post("/", addWfhGroup);
router.put("/assignTo/:wfh_group_id", AssigneEmployeeByGroupId);
router.patch("/:wfh_group_id", updateWfhGroupById);
router.delete("/:wfh_group_id", deleteWfhGroupById);
router.delete(
  "/deleteEmp/:wfh_group_id/:employee_id",
  deleteIndividualfromWfhGroup
);
module.exports = router;
