const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");

dotenv.config({
  path: path.resolve(path.join(__dirname, "../../"), `.env`),
});

const SSL_OPTIONS = {};
if (process.env.HTTP_SCHEME === "https") {
  ((SSL_OPTIONS.key = fs.readFileSync(process.env.PRIVATE_KEY_PATH)),
    (SSL_OPTIONS.cert = fs.readFileSync(process.env.SSL_CERTIFICATE_PATH)));
}

module.exports = {
  DB: process.env.DB_URL,
  JWT_SECRET: process.env.JWT_SECRET,
  SLACK_BOT_TOKEN: process.env.SLACK_BOT_TOKEN,
  SLACK_USER_TOKEN: process.env.SLACK_USER_TOKEN,
  OLD_OFFICE: process.env.OLD_OFFICE,
  NEW_OFFICE: process.env.NEW_OFFICE,
  PRIVATE_KEY_PATH: process.env.PRIVATE_KEY_PATH,
  SSL_CERTIFICATE_PATH: process.env.SSL_CERTIFICATE_PATH,
  port: process.env.APP_PORT || 8000,
  url: process.env.URL,
  GEMINI_KEY: process.env.GEMINI_API_KEY,
  HTTP_SCHEME: process.env.HTTP_SCHEME,
  SSL_OPTIONS,
  corsOptions: {
    origin: "*",
    credentials: true,
  },
  sessionOptions: {
    secret: "virtuoswaysoftware",
    resave: false,
    saveUninitialized: true,
    cookie: { secure: true },
  },
  aws: {
    accessKeyId: process.env.AWS_ACCESS_KEY_ID,
    secretAccessKey: process.env.AWS_SECRET_ACCESS_KEY,
    s3: {
      bucket: process.env.S3_BUCKET,
      region: process.env.S3_REGION,
    },
  },

  smtp: {
    host: process.env.EMAIL_HOST,
    port: process.env.EMAIL_PORT,
    user: process.env.EMAIL_HOST_USER,
    pass: process.env.EMAIL_HOST_PASSWORD,
  },
};
