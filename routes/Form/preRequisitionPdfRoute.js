const express = require("express");
const router = express.Router();
const {
  generatePreRequisitionPdf,
} = require("../../controller/Form/preRequisitionPdfController");
const {
  generateFullRequisitionPdf,
} = require("../../controller/Form/fullRequisitionPdfController");

router.post("/pre-requisition/generate-pdf", generatePreRequisitionPdf);
router.post("/full-requisition/generate-pdf", generateFullRequisitionPdf);

module.exports = router;
