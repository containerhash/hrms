const jwt = require("jsonwebtoken");
const { Employee } = require("../model/Employee/Employee");
const userModel = require("../model/Users/userModals");
const { JWT_SECRET } = require("../config");
const { request } = require("express");

const authenticate = (roles) => async (req, res, next) => {
  const token = req.headers.authorization?.split(" ")[1];

  if (!token) {
    return res.status(401).json({ error: "Missing token" });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);

    if (roles && !roles.includes(decoded.role)) {
      return res.status(403).json({ error: "Access denied" });
    }

    if (decoded.role === "user") {
      const user = await Employee.findOne({ email: decoded.email });
      const userSn = req.query.userSn;
      const userSnDb = user?.employeeNumber;

      if (userSn && userSnDb && userSnDb != userSn) {
        return res.status(403).json({ error: "Access denied" });
      }
    }

    next();
  } catch (error) {
    console.log(error);
    return res.status(401).send({ error: "Please authenticate" });
  }
};

const verifyToken = async (req, res, next) => {
  const token =
    req.body.token ||
    req.query.token ||
    (req.headers.authorization && req.headers.authorization.split(" ")[1]);

  if (!token) {
    return res.status(403).send("A token is required for authentication");
  }
  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    req.user = decoded;
    const checkEmployee = await Employee.findOne({ email: req.user.email });

    if (!checkEmployee) {
      throw new Error("Employee No longer exists.");
    }
    req.user.empId = checkEmployee._id.toString();
  } catch (err) {
    return res.status(401).send("Invalid Token");
  }
  return next();
};

/**
 * AUTHENTICATION MIDDLEWARE
 */

const authenticationMiddleware = async (req, res, next) => {
  const token =
    req.headers.authorization && req.headers.authorization.split(" ")[1];
  if (token) {
    try {
      const decoded = jwt.verify(token, JWT_SECRET);
      const user = await userModel.findOne({ email: decoded.email });
      user.isAuthenticated = true;
      req.user = user;
    } catch (err) {
      return res.status(401).json({ message: "Invalid Token" });
    }
  } else {
    req.user = null;
  }

  return next();
};

/**
 * Middleware to check if user has required roles
 * @param {Array} allowedRoles - Array of role names that are allowed to access the route
 */
const authorize = (allowedRoles = []) => {
  return (req, res, next) => {
    try {
      // Get user from request (set by verifyToken middleware)
      const user = req.user;

      if (!user) {
        return res
          .status(401)
          .json({ error: "Unauthorized - User not authenticated" });
      }

      // If no roles specified, allow access
      if (!allowedRoles || allowedRoles.length === 0) {
        return next();
      }

      // Check if user has any of the allowed roles
      const hasPermission = allowedRoles.some((role) =>
        user.roles?.includes(role)
      );

      if (!hasPermission) {
        return res.status(403).json({
          error: "Forbidden - Insufficient permissions",
          requiredRoles: allowedRoles,
          userRoles: user.roles || [],
        });
      }

      next();
    } catch (error) {
      console.error("Authorization error:", error);
      res
        .status(500)
        .json({ error: "Internal server error during authorization" });
    }
  };
};

module.exports = {
  authenticate,
  verifyToken,
  authenticationMiddleware,
  authorize,
};
