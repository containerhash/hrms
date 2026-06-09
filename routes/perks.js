const express = require("express");
const multer = require("multer");
const {
  createPerk,
  getPerks,
  getPerk,
  getPerkItem,
  deletePerk,
  deletePerkItem,
  updatePerkItem,
  createPerkV1,
  updatePerkItemV1,
} = require("../controller/Perks/perksController");

/* MULTER CONFIG */
const storage = multer.memoryStorage();
const upload = multer({ storage });

const router = express.Router();

router
  .route("/")
  .get(getPerks)
  .post(
    (req, res, next) => {
      const version = req.headers["accept-version"];
      if (version === "v1") {
        return createPerkV1(req, res);
      }
      next();
    },
    upload.single("image"),
    createPerk
  );

router
  .route("/:id/items/:itemId")
  .get(getPerkItem)
  .patch(
    (req, res, next) => {
      const version = req.headers["accept-version"];
      if (version === "v1") {
        return updatePerkItemV1(req, res);
      }
      next();
    },
    upload.single("image"),
    updatePerkItem
  )
  .delete(deletePerkItem);
router.route("/:id").get(getPerk).delete(deletePerk);

module.exports = router;
