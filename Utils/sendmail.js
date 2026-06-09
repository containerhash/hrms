const nodemailer = require("nodemailer");
const { host, port, user, pass } = require("./../config/index").smtp;

const sendEmail = async (to, subject, text, html = "") => {
  try {
    const transporter = nodemailer.createTransport({
      host: host,
      port: port,
      secure: true,
      auth: {
        user: user,
        pass: pass,
      },
    });

    const mailOptions = {
      from: process.env.EMAIL_HOST_USER,
      to: to,
      subject: subject,
      text: text,
      html: html,
    };

    const info = await transporter.sendMail(mailOptions);
    console.log("Email sent: %s", info.messageId);
  } catch (error) {
    console.error("Error sending email:", error);
  }
};

module.exports = sendEmail;

// const sendEmail = require("./src/Utils/sendmail");

// const to = "bpokhrel@eeposit.com";
// const subject = "Test Email";
// const text = "This is a test email";
// const html = "<b>This is a test email</b>";

// try {
//   sendEmail(to, subject, text, html);
// } catch (e) {
//   console.log(e, "e");
// }
