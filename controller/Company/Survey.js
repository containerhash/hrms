const Logger = require("./../../../logger")("surveycontroller.js");
const createForm = async (req, res) => {
  try {
    res.status(200).json({ message: "Survey Form" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};
module.exports = { createForm };
