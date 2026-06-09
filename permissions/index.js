const isAuthenticated = (req, res, next) => {
  if (req.user && req.user.isAuthenticated) {
    return next();
  }
  res.status(403).json({ message: "Forbidden" });
};
const isOtpVerified = async (req, res, next) => {
  if (!req.user.isFirsttimeLogin) {
    return next();
  }
  res.status(403).json({ message: "Forbidden" });
};
const isAdmin = (req, res, next) => {
  const role = req.user.role;
  if (role === "ADMIN") {
    return next();
  }
  res.status(403).json({ message: "Forbidden" });
};

module.exports = { isAuthenticated, isOtpVerified, isAdmin };
