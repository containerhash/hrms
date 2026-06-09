var winston = require("winston");
var expressWinston = require("express-winston");
var config = require("../config");

var debug_transports = [
  ...(config.NODE_ENV === "PROD"
    ? [
        new winston.transports.File({
          dirname: "logs",
          name: "debug",
          filename: "debug.log",
          silent: false,
          lazy: false,
          maxsize: 10000,
          maxFiles: 100,
          tailable: true,
        }),
      ]
    : [new winston.transports.Console()]),
];

var error_transports = [
  new winston.transports.File({
    dirname: "logs",
    name: "error",
    filename: `${new Date().toJSON().slice(0, 10)}-error.log`,
    silent: false,
    lazy: false,
    maxsize: 1000,
    maxFiles: 100,
    tailable: true,
  }),
];

var debug_logger = winston.createLogger({
  level: "debug",
  transports: [new winston.transports.Console()],
});

var error_logger = expressWinston.errorLogger({
  transports: error_transports,
  format: winston.format.combine(
    winston.format.colorize(),
    winston.format.json()
  ),
});

module.exports = {
  DEBUG_LOGGER: debug_logger,
  DEBUG_TRANSPORTS: debug_transports,
  ERROR_LOGGER: error_logger,
};
