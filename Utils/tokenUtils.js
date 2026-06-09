const dotenv = require("dotenv");
const jwt = require("jsonwebtoken");
const { JWT_SECRET } = require("../config");
dotenv.config({ path: "../../config.env" });
const createTokenNoExpiry = (IpAddress) => {
  try {
    const token = jwt.sign({ IpAddress: IpAddress }, JWT_SECRET, {
      expiresIn: "100y",
    });
    return token;
  } catch (err) {
    console.error("Error creating token:", err);
    return null;
  }
};

const decryptToken = (token) => {
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    return decoded;
  } catch (err) {
    console.error("Error decoding token:", err);
    return null;
  }
};
module.exports = { createTokenNoExpiry, decryptToken };
