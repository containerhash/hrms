const { WebClient } = require("@slack/web-api");
const { Employee } = require("../../model/Employee/Employee");
const Logger = require("./../../../logger")("authcontroller.js");

const {
  hashedPassword,
  comparePassword,
  createToken,
} = require("../../Utils/authServices");

const randomstring = require("randomstring");
const jwt = require("jsonwebtoken");
const { JWT_SECRET, SLACK_BOT_TOKEN } = require("../../config");
const userModel = require("../../model/Users/userModals");
const { sendForgotPasswordEmail } = require("../../service/mailService");

const slackBotToken = SLACK_BOT_TOKEN;
const slackClient = new WebClient(slackBotToken);

//register new user/admin
const registerUser = async (req, res) => {
  const { email, password, userName, role } = req.body;
  try {
    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required fields!",
      });
    }

    const user = await userModel.findOne({
      email,
    });

    if (user) {
      return res.status(400).json({ message: "User Already Exists" });
    }
    const hashed = await hashedPassword(password);
    const newUser = new userModel({ email, userName, role, password: hashed });
    await newUser.save();
    res.status(201).json({ message: "User Created Successfully", newUser });
  } catch (e) {
    Logger.printInfo(`Error in registerUser: ${e}`);
    res.status(400).json({ message: "Something went wrong", e });
  }
};

const loginUser = async (req, res) => {
  const { email, password } = req.body;
  try {
    const user = await userModel.findOne({
      email,
    });
    if (!user) {
      throw new Error(
        "Please make sure your username and password are correct."
      );
    }
    const userDetails = await Employee.findOne(
      { email },
      { employeeNumber: 1, employeeName: 1 }
    );
    if (!userDetails) {
      throw new Error("Employee Not Found");
    }

    const isMatch = await comparePassword(password, user.password);

    if (!isMatch) {
      throw new Error(
        "Please make sure your username and password are correct."
      );
    }

    const token = createToken({
      id: user._id,
      role: user.role,
      email: user.email,
    });

    res.status(200).json({
      success: true,
      message: "User Logged In Successfully",
      user,
      userDetails,
      token,
    });
  } catch (e) {
    Logger.printInfo(`Error in loginUser: ${e.message}`);
    res.status(400).json({ message: e.message, success: false });
  }
};

const getUsers = async (req, res) => {
  try {
    const users = await userModel.find({});
    res.status(200).json({ message: "Users Fetched Successfully", users });
  } catch (e) {
    Logger.printInfo(`Error in getUsers: ${e}`);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const deleteUser = async (req, res) => {
  const { id } = req.params;
  try {
    const user = await userModel.findByIdAndDelete(id);
    if (!user) {
      return res.status(404).json({ message: "user Not Found" });
    }
    res.status(200).json({ message: "User Deleted Successfully", user });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

//to get slackId from user email
const lookupUserByEmail = async (email) => {
  try {
    const response = await slackClient.users.lookupByEmail({
      email,
    });

    return response.user.id;
  } catch (error) {
    Logger.printInfo(`Error looking up user by email: ${error}`);
    return null;
  }
};

const forgotPassword = async (req, res) => {
  const { email } = req.body;

  try {
    const user = await userModel.findOne({ email: email });

    if (!user) {
      throw new Error("User Not Found");
    }

    const userId = await lookupUserByEmail(email);
    if (!userId) {
      throw new Error("User Not Found on Slack ");
    }

    const otp = randomstring.generate({ length: 6, charset: "numeric" });
    const token = jwt.sign({ email: email, otp: otp }, JWT_SECRET, {
      expiresIn: "5m",
    });

    user.resetPasswordToken = token;
    user.resetPasswordExpiry = Date.now() + 5 * 60 * 1000;

    await user.save();

    const forgotEmailModel = { email: email, otp: otp };
    await sendForgotPasswordEmail(forgotEmailModel);
    const result = await slackClient.chat.postMessage({
      channel: userId,
      text: `Your OTP for resetting your password is ${otp}. This OTP will expire in 5 minutes.`,
    });
    console.log(`OTP sent to user ${userId}: ${result.ts}`);
    res
      .status(200)
      .json({ success: true, message: "OTP sent successfully", email });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

const verifyOTP = async (req, res) => {
  const { otp, email } = req.body;

  if (!email || !otp) {
    return res.status(400).json({ message: "Invalid request" });
  }

  try {
    const user = await userModel.findOne({ email: email });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (
      !user.resetPasswordToken ||
      user.resetPasswordExpiry < Date.now()
    ) {
      return res.status(401).json({ message: "OTP expired or invalid" });
    }

    const decodedToken = jwt.verify(user.resetPasswordToken, JWT_SECRET);
    if (decodedToken.otp !== otp) {
      return res.status(401).json({ message: "Invalid OTP" });
    }

    // Generate a new verified token for password change
    const verifiedToken = jwt.sign({ email: email, type: 'password_reset' }, JWT_SECRET, {
      expiresIn: "5m",
    });

    user.resetPasswordToken = verifiedToken;
    user.resetPasswordExpiry = Date.now() + 5 * 60 * 1000; // Extend expiry for password change
    await user.save();

    res.status(200).json({ 
      success: true, 
      message: "OTP verified successfully",
      resetToken: verifiedToken 
    });
  } catch (error) {
    Logger.printInfo(`Error verifying OTP: ${error}`);
    res.status(500).json({ message: "Verification failed", error: error.message });
  }
};

const changePassword = async (req, res) => {
  const { email, password, confirmPassword, resetToken } = req.body;

  if (!resetToken) {
    return res.status(401).json({ success: false, message: "Unauthorized password change attempt" });
  }

  try {
    // Verify the token
    const decoded = jwt.verify(resetToken, JWT_SECRET);
    if (decoded.email !== email || decoded.type !== 'password_reset') {
      return res.status(401).json({ success: false, message: "Invalid reset token" });
    }

    const user = await userModel.findOne({ email: email });
    if (!user) {
      return res.status(404).json({ message: "User not found" });
    }

    if (user.resetPasswordToken !== resetToken) {
      return res.status(401).json({ success: false, message: "Reset token has already been used or is invalid" });
    }

    const password_hashed = await hashedPassword(password);
    const confirmPassword_hashed = await hashedPassword(confirmPassword);

    const isMatch = await comparePassword(password, confirmPassword_hashed);
    if (!isMatch) {
      return res
        .status(400)
        .json({ message: "Password does not match the confirm password" });
    }

    user.password = password_hashed;
    user.isFirsttimeLogin = false;
    user.resetPasswordToken = null; // Clear the token after use
    user.resetPasswordExpiry = null;
    await user.save();

    res.status(200).json({ success: true, message: "Password updated successfully" });
  } catch (error) {
    Logger.printError(`Error changing password: ${error}`);
    res.status(500).json({ success: false, message: "Failed to change password", error: error.message });
  }
};

const verifyTokenAPI = async (req, res) => {
  const token = req.headers.authorization.split(" ")[1];
  if (!token) {
    return res.status(401).json({ error: "Missing token" });
  }
  const decoded = jwt.verify(token, JWT_SECRET);
  const { role, email } = decoded;
  const userDetails = await Employee.findOne({ email: email });

  const empId = userDetails?._id;
  const employeeNumber = userDetails?.employeeNumber;
  const designation = userDetails?.designation;

  res
    .status(200)
    .json({
      success: true,
      role,
      email,
      userSn: employeeNumber,
      empId,
      designation,
    });
};

const uploadAvatar = async (req, res) => {
  console.log(req.file);
  res.send({});
};

module.exports = {
  registerUser,
  loginUser,
  getUsers,
  deleteUser,
  forgotPassword,
  verifyOTP,
  changePassword,
  verifyTokenAPI,
  uploadAvatar,
};
