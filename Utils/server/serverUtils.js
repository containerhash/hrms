const https = require("https");
const config = require("../../config");
const generateServer = (NODE_ENV, app) => {
  const http_scheme = process.env.HTTP_SCHEME;
  if (http_scheme === "https") {
    console.log(" Server is running on secure mode");
    return https.createServer(config.SSL_OPTIONS, app);
  }
  console.log("✅ Server is Running on  insecure mode");
  return app;
};
module.exports = generateServer;
