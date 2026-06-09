const express = require("express");
const {
  getAssetDashboardData,
  getCategoryData,
  getAllAssetAuditData,
} = require("../../controller/Assets/AssetDashboardController");
const router = express.Router();

router.get("/", getAssetDashboardData);
router.get("/categoryData", getCategoryData);
router.get("/allAssetAudit", getAllAssetAuditData);

module.exports = router;
