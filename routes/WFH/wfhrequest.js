const express = require("express");
const {
  addWfhRequest,
  changeWFHRequestStatus,
  getWFHRequest,
  getWFHRequestByEmployeeId,
  handleclockinrequest,
  handleclockoutrequest,
  deletependingWFHRequest,
  cancelWFHRequest,
  adminDeleteWFHRequest,
  updateWFHRequest,
} = require("../../controller/WFH/wfhrequest");

const router = express.Router();
router.post("/", addWfhRequest);
router.patch("/", changeWFHRequestStatus);
router.get("/", getWFHRequest);
router.get("/:employeeId", getWFHRequestByEmployeeId);
router.post("/clockin", handleclockinrequest);
router.post("/clockout", handleclockoutrequest);
router.delete("/:wfh_request_id", deletependingWFHRequest);
router.patch("/cancel/:wfh_request_id", cancelWFHRequest);
router.delete("/admin/:wfh_request_id", adminDeleteWFHRequest);
router.put("/:wfh_request_id", updateWFHRequest);
module.exports = router;
