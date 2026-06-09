function conflictResponse(res, message) {
  return res.status(409).json({
    success: false,
    message: message,
  });
}

module.exports = { conflictResponse };
