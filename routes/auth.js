const express = require("express");

const { isAuthenticated, isOtpVerified } = require("../permissions");
const {
  registerUser,
  loginUser,
  getUsers,
  deleteUser,
  forgotPassword,
  verifyOTP,
  changePassword,
  verifyTokenAPI,
  uploadAvatar,
} = require("../controller/Auth/authentication");
const multer = require("multer");

const router = express.Router();
const upload = multer({ dest: "public/profile" });
router.post("/register", registerUser);
router.post("/login", loginUser);
router.route("/").get(isAuthenticated, isOtpVerified, getUsers);
router.delete("/:id", isAuthenticated, deleteUser);
router.post("/forgotPassword", forgotPassword);
router.post("/verifyOTP", verifyOTP);
router.post("/changePassword", changePassword);
//verify Token
router.get("/verifyToken", isAuthenticated, verifyTokenAPI);
router.post(
  "/avatar",
  upload.single("avatar"),
  uploadAvatar,
  (error, req, res) => {
    res.status(400).send({ error: error.message });
  }
);

module.exports = router;
