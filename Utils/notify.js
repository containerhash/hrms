const Logger = require("./../../logger")("notify.js");
const sendEmail = async (
  subject,
  body,
  receivers,
  html,
  is_daemon,
  bcc = [],
  cc = []
) => {
  const emailModel = {
    subject: subject,
    body: body,
    receivers: receivers,
    //from: from,
    bcc: bcc,
    cc: cc,
    html: html,
    // file: file,
    is_daemon: is_daemon,
  };

  const headers = {
    "Content-Type": "application/json",
    Authorization: `Token ${process.env.NOTIFICATION_TOKEN}`, // Add any other headers as needed
  };

  const options = {
    method: "POST",
    body: JSON.stringify(emailModel),
    headers: headers,
  };
  const url = "http://65.0.125.26:8000/api/v1/services/email/";
  try {
    // SAFETY Catch: Only allow external emails in PRODUCTION. 
    // In non-prod, only allow @eeposit.com and @virtuosway.com.
    const isProduction = process.env.NODE_ENV === 'prod' || process.env.NODE_ENV === 'production';
    const safeDomains = ['@eeposit.com', '@virtuosway.com'];

    const internalReceivers = receivers.filter(email =>
      safeDomains.some(domain => email.toLowerCase().endsWith(domain))
    );
    const externalReceivers = receivers.filter(email =>
      !safeDomains.some(domain => email.toLowerCase().endsWith(domain))
    );

    if (!isProduction) {
      if (externalReceivers.length > 0) {
        console.warn(`[DEV SAFETY] Blocked external emails in '${process.env.NODE_ENV}' environment: ${externalReceivers.join(', ')}`);

        if (internalReceivers.length === 0) {
          return {
            success: true,
            message: "Email skipped (External emails blocked in non-prod)",
            mocked: true
          };
        }

        // If there are some internal receivers, proceed only with those
        emailModel.receivers = internalReceivers;
        options.body = JSON.stringify(emailModel);
      }
    }

    const response = await fetch(url, options);
    const jsonResponse = await response.json();
    return jsonResponse;
  } catch (err) {
    Logger.printInfo(`Error in sending email: ${err}`);
    throw err;
  }
};
const sendSlackNotification = async (
  message,
  is_daemon = false,
  users = [],
  channels = []
) => {
  const slackNotification = {
    message: message,
    channels: channels,
    users: users,
    is_daemon: is_daemon,
  };
  const headers = {
    "Content-Type": "application/json",
    Authorization: `Token ${process.env.NOTIFICATION_TOKEN}`, // Add any other headers as needed
  };
  const options = {
    method: "POST",
    body: JSON.stringify(slackNotification),
    headers: headers,
  };
  const url = "http://65.0.125.26:8000/api/v1/services/slack/message/";
  try {
    const response = await fetch(url, options);
    const jsonResponse = await response.json();
    return jsonResponse;
  } catch (err) {
    Logger.printInfo(`Error in sending email: ${err}`);
    throw err;
  }
};

const sendInterviewNotification = async ({
  type = "interview_scheduled",
  interviewData,
  meetLink = "",
  resumeLink = "",
  recipients = [],
  scheduleAt = null,
} = {}) => {
  if (!interviewData || !Array.isArray(recipients) || recipients.length === 0) {
    throw new Error("Missing required parameters for interview notification");
  }

  // Base message template
  const baseMessage = {
    [type === "interview_scheduled"
      ? "New Interview Scheduled"
      : "⏰ Interview Reminder"]: [
        `- Round: ${interviewData.interviewRound || "N/A"}`,
        `- Applicant: ${interviewData.applicantId?.fullName || interviewData.applicantName || "N/A"}`,
        `- Position: ${interviewData.jobId?.title || interviewData.jobTitle || "N/A"}`,
        `- Date & Time: ${new Date(interviewData.scheduledDate).toLocaleString()}`,
        meetLink ? `- Meeting Link: ${meetLink}` : "",
        resumeLink ? `- Resume: ${resumeLink}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
  };

  const message = Object.entries(baseMessage)
    .map(([title, content]) => `*${title}*\n${content}`)
    .join("\n\n");

  const notification = {
    message,
    users: recipients,
    channels: [],
    is_daemon: false,
    ...(scheduleAt && { schedule_at: Math.floor(scheduleAt.getTime() / 1000) }), // Convert to Unix timestamp
  };

  const headers = {
    "Content-Type": "application/json",
    Authorization: `Token ${process.env.NOTIFICATION_TOKEN}`,
  };

  const endpoint = scheduleAt
    ? "http://65.0.125.26:8000/api/v1/services/slack/schedule-message/"
    : "http://65.0.125.26:8000/api/v1/services/slack/message/";

  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers,
      body: JSON.stringify(notification),
    });
    return await response.json();
  } catch (error) {
    Logger.printInfo(
      `Error sending ${scheduleAt ? "scheduled " : ""}Slack notification:`,
      error
    );
    throw error;
  }
};

module.exports = {
  sendEmail,
  sendSlackNotification,
  sendInterviewNotification,
};
