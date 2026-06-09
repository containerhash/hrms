const express = require("express");
const router = express.Router();
const multer = require("multer");

const {
  postAnnouncement,
  getAnnouncement,
  getSingleAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  rsvpAnnouncement,
  getUpcomingAnnouncements,
  getPastAnnouncements,
} = require("../../controller/Announcement/announcement");

// MULTER memory storage for image upload
const storage = multer.memoryStorage();
const upload = multer({ storage });

router.post("/", upload.single("image"), postAnnouncement);
router.get("/all/:id", getAnnouncement);
router.get("/:id", getSingleAnnouncement);
router.get("/filter/upcoming", getUpcomingAnnouncements);
router.get("/filter/past", getPastAnnouncements);
router.patch("/:id", upload.single("image"), updateAnnouncement);
router.put("/:id", upload.single("image"), updateAnnouncement);
router.delete("/:id", deleteAnnouncement);
router.post("/:id/rsvp", rsvpAnnouncement);

module.exports = router;
