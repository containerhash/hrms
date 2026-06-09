const mongoose = require("mongoose");
const { DB } = require("../config");
const Logger = require("../../logger")("db/index.js");
mongoose.set("strictQuery", true);

module.exports = {
  connectDB: () => {
    mongoose
      .connect(DB)
      .then(() => {
        console.log("Database connection Successful");
      })
      .catch((err) => {
        Logger.printInfo(`DB Connection Error ${err}`);
      });
  },

  disconnectDB: () => {
    mongoose
      .disconnect()
      .then(() => {
        console.log("Database disconnected");
      })
      .catch((err) => {
        console.error(`Error disconnecting from database: ${err}`);
      });
  },
};
