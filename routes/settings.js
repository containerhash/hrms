const express = require("express");
const multer = require("multer");
const {
  addSystemInformation,
  addCompanyInformation,
  addCompanyLocation,
  deleteCompanyLocation,
  updateCompanyLocation,
  getSystemInformation,
  getCompanyLocations,
  getCompanyLocationByID,
  getCompanyFiscalYearDetail,
  addCompanyFiscalYear,
  getAllUser,
  updateUser,
  deleteUser,
} = require("../controller/Admin/settingsController");

const storage = multer.memoryStorage();
const upload = multer({ storage: storage });

const router = express.Router();

router
  .route("/firm/:firmId/systemInformation")
  .post(addSystemInformation)
  .get(getSystemInformation);

router
  .route("/firm/:firmId/companyInformation")
  .post(upload.single("logo"), addCompanyInformation);

router
  .route("/firm/:firmId/companyLocation")
  .post(addCompanyLocation)
  .get(getCompanyLocations);
router
  .route("/firm/:firmId/companyLocation/:id")
  .get(getCompanyLocationByID)
  .patch(updateCompanyLocation)
  .delete(deleteCompanyLocation);
router
  .route("/firm/:firmId/companyFiscalYear")
  .get(getCompanyFiscalYearDetail)
  .post(addCompanyFiscalYear);

router.route("/users").get(getAllUser);
router.route("/user/:id").post(updateUser);
router.route("/user/:id").delete(deleteUser);

module.exports = router;
