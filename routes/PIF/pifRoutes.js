const express = require("express");
const router = express.Router();
const {
  assignPIF,
  getMyPIF,
  getAllPIFs,
  submitPIF,
  updatePIF,
  deletePIF,
} = require("../../controller/PIF/pifController");

// Admin assigns PIF form to an employee
router.post("/assign", assignPIF);

// Employee gets their own PIF
router.get("/my-pif", getMyPIF);

// Admin gets all PIFs
router.get("/all", getAllPIFs);

// Employee submits/saves draft of PIF form
router.put("/submit/:id", submitPIF);

// Admin updates a PIF form
router.put("/update/:id", updatePIF);

// Admin deletes a PIF form
router.delete("/delete/:id", deletePIF);

module.exports = router;
