const express = require("express");
const router = express.Router();
const {
  addOutstationRequest,
  getOutstationRequests,
  changeOutstationRequestStatus,
  deletePendingOutstationRequest,
  getPendingOutstationRequests,
  editOutstationRequest,
} = require("../controller/Outstation/outstationRequest");

// Submit new outstation request
router.post("/request", addOutstationRequest);

// Get pending outstation requests (admin/manager only)
router.get("/requests/pending", getPendingOutstationRequests);

// Get outstation requests (by role)
router.get("/requests", getOutstationRequests);

// Edit a pending outstation request
router.put("/request/:id", editOutstationRequest);

// Approve/reject outstation request
router.patch("/request/:id/status", changeOutstationRequestStatus);

// Delete pending outstation request
router.delete("/request/:id", deletePendingOutstationRequest);

module.exports = router;
