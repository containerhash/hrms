const express = require("express");
const router = express.Router();
const {
  createAssetCategory,
  getAssetCategory,
  updateAssetCategory,
  deleteAssetCategory,
} = require("../../controller/Assets/AssetCategoryController");

router.route("/").post(createAssetCategory).get(getAssetCategory);
router.route("/:id").patch(updateAssetCategory).delete(deleteAssetCategory);

module.exports = router;
