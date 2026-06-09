const express = require("express");
const { getSignedUrl, getUploadUrl } = require("../Utils/s3");

const router = express.Router();

router.get("/signedUrl", async (req, res) => {
  const url = await getSignedUrl(req.body.filename);
  res.status(200).json({ message: "Signed Url", data: url });
});

router.get("/uploadUrl", async (req, res) => {
  let { ext, fileType } = req.query;
  const decodedExt = decodeURIComponent(ext);
  const decodedFileType = decodeURIComponent(fileType);
  const { readUrl, url } = await getUploadUrl(decodedExt, decodedFileType);
  res.status(200).json({ message: "Upload Url", data: { readUrl, url } });
});

module.exports = router;
