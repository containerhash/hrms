const express = require("express");
const router = express.Router();
const multer = require("multer");
const {
  addAsset,
  getAssetSummary,
  getAssetSummaryById,
  deleteAsset,
  assetImportFile,
  updateAssetSummary,
  deleteAssetImage,
  assetOtherUpdates,
  getDashboardCheckOutTableData,
} = require("../../controller/Assets/AssetController");

// MULTER CONFIG FOR ADD & UPDATE ASSET
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
});

// MULTER CONFIG FOR ASSET FILE UPLOAD
const importStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    cb(null, "public");
  },
});
const uploadFile = multer({ storage: importStorage });

router.get("/getDashboardCheckOutTableData", getDashboardCheckOutTableData);
router.route("/").post(upload.array("image", 5), addAsset).get(getAssetSummary);
router.patch("/updateOthers", assetOtherUpdates);
router.post(
  "/assetImportFile",
  uploadFile.single("importFile"),
  assetImportFile
);
router
  .route("/:id")
  .get(getAssetSummaryById)
  .delete(deleteAsset)
  .patch(upload.array("image", 5), updateAssetSummary);

router.delete("/deleteAssetImage/:fileName", deleteAssetImage);

module.exports = router;
