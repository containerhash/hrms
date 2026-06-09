const { sendSESMail } = require("../../Utils/awsSES");
const Logger = require("./../../../logger")("confirmationMail.js");

const confirmationEmail = async (req, res) => {
  const { recipient } = req.body;

  const emailVars = {
    subject: "Test",
    recipient,
    body: "test",
    source: "aranabhat@eeposit.com",
  };
  try {
    await sendSESMail(emailVars);
    res.status(200).json({
      status: "success",
      message: "Email sent Successfuly",
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(500).json({
      status: "error",
      message: "Something went wrong",
    });
  }
};

module.exports = {
  confirmationEmail,
};
