const applicantModel = require("../../model/Jobs/Applicant");
const { sendEmail } = require("../../Utils/notify");
const { ApplicationHistory, historyAction } = require("../../model/Jobs/ApplicationHistory");

function createRejectionEmailTemplate(name) {
  const subject = "Application Update: Virtuosway";
  const content = `
    <h2>Hi ${name},</h2>
    <p>Thank you for taking the time to interview with us and for your interest in joining Virtuosway.</p>
    <p>After careful consideration, we regret to inform you that we will not be moving forward with your application at this time. This decision was not an easy one, as we had several strong candidates, including yourself.</p>
    <p>We truly appreciate the effort you put into the process and the opportunity to learn more about your background and experience. While this particular role may not be the right fit, we will certainly keep your profile on record for any future opportunities that may align better with your skills and expectations.</p>
    <p>Thank you once again for your interest in Virtuosway. We wish you all the best in your future endeavors.</p>
    <p>Best regards,<br>HRD</p>
  `;

  return {
    subject,
    html: `
      <!DOCTYPE html>
      <html>
      <head>
        <style>
          body { font-family: Arial, sans-serif; line-height: 1.6; color: #333; }
          .container { max-width: 800px; margin: 0 auto; padding: 20px; }
          .header { text-align: center; margin-bottom: 30px; }
          .logo { max-width: 200px; height: auto; }
          .content { background: #f9f9f9; padding: 24px; border-radius: 5px; }
          .footer { text-align: center; margin-top: 30px; font-size: 12px; color: #666; }
        </style>
      </head>
      <body>
        <div class="container">
          <div class="header">
            <img src="https://virtuosway.com/static/media/Vlogo.32c7745febace4c77327.png" alt="Virtuosway Logo" class="logo">
          </div>
          <div class="content">
            ${content}
          </div>
          <div class="footer">
            <p>This is an automated message. Please do not reply to this email.</p>
            <p>&copy; ${new Date().getFullYear()} Virtuosway. All rights reserved.</p>
          </div>
        </div>
      </body>
      </html>
    `,
  };
}

const sendRejectionMail = async (req, res) => {
  try {
    const { id } = req.params;
    const applicant = await applicantModel.findById(id);
    if (!applicant) {
      return res
        .status(404)
        .json({ success: false, message: "Applicant not found." });
    }
    if (applicant.status !== "rejected") {
      return res
        .status(400)
        .json({ success: false, message: "Applicant status is not rejected." });
    }
    const { subject, html } = createRejectionEmailTemplate(applicant.fullName);
    await sendEmail(subject, html, [applicant.email], true, false);
    
    // Create timeline entry for the rejection email
    await ApplicationHistory.create({
      applicantId: applicant._id,
      action: historyAction.REJECTION_EMAIL_SENT,
      changedBy: req.user?.id || req.user?._id,
      metadata: {
        emailSubject: subject,
        recipient: applicant.email,
        status: 'SENT'
      }
    });
    
    res.status(200).json({ 
      success: true, 
      message: "Rejection email sent successfully." 
    });
  } catch (error) {
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = { sendRejectionMail };
