const { WebClient } = require("@slack/web-api");
const Logger = require("./../../logger")("slackService");

const slack = new WebClient(process.env.SLACK_BOT_TOKEN);

const cancelScheduledReminder = async (email, scheduledMessageId) => {
  try {
    const user = await slack.users.lookupByEmail({ email });
    if (!user?.user?.id) {
      return { success: false, error: "User not found" };
    }

    const conversation = await slack.conversations.open({
      users: user.user.id,
      return_im: true,
    });

    await slack.chat.deleteScheduledMessage({
      channel: conversation.channel.id,
      scheduled_message_id: scheduledMessageId,
    });

    return { success: true };
  } catch (error) {
    Logger.printError("Error cancelling scheduled message:", error);
    return { success: false, error: error.message };
  }
};

const sendDirectMessage = async (email, message, scheduledTime) => {
  try {
    const user = await slack.users.lookupByEmail({ email });
    if (!user?.user?.id) {
      return { success: false, error: "User not found" };
    }

    const conversation = await slack.conversations.open({
      users: user.user.id,
      return_im: true,
    });

    const messagePayload = {
      channel: conversation.channel.id,
      text: message,
      unfurl_links: false,
      unfurl_media: false,
    };

    if (scheduledTime) {
      const postAt = Math.floor(new Date(scheduledTime).getTime() / 1000);
      const result = await slack.chat.scheduleMessage({
        ...messagePayload,
        post_at: postAt,
      });
      return {
        success: true,
        scheduled: true,
        postAt: postAt,
        scheduledMessageId: result.scheduled_message_id,
      };
    }

    // Otherwise send immediately
    await slack.chat.postMessage(messagePayload);
    return { success: true };
  } catch (error) {
    Logger.printError("Error sending direct message:", error);
    return { success: false, error: error.message };
  }
};

const sendInterviewReminder = async (
  interviewData,
  email,
  meetLink = "",
  scheduledTime
) => {
  if (!interviewData || !email) {
    throw new Error("Missing required parameters for interview reminder");
  }

  const message = [
    "⏰ *Interview Reminder*",
    `- Round: ${interviewData.interviewRound || "N/A"}`,
    `- Applicant: ${interviewData.applicantId?.fullName || interviewData.applicantName || "N/A"}`,
    `- Position: ${interviewData.jobId?.title || interviewData.jobTitle || "N/A"}`,
    `- Scheduled: ${new Date(interviewData.scheduledDate).toLocaleString()}`,
    meetLink ? `- Meeting Link: ${meetLink}` : "",
    interviewData.applicantId
      ? `- Resume: ${(process.env.URL || "")}${(process.env.URL && process.env.URL.endsWith('/')) ? '' : '/'}api/applicant/resume/${interviewData.applicantId._id || interviewData.applicantId}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");

  return sendDirectMessage(email, message, scheduledTime);
};

const handleInterviewReminders = async (
  interviewData,
  meetLink,
  existingInterview = null
) => {
  const reminders = [];

  try {
    // Cancel any existing reminders
    if (existingInterview?.slackReminders?.length) {
      for (const reminder of existingInterview.slackReminders) {
        if (reminder.status === "scheduled" && reminder.scheduledMessageId) {
          await cancelScheduledReminder(
            reminder.interviewerEmail,
            reminder.scheduledMessageId
          ).catch((err) =>
            console.error(
              `Error cancelling reminder for ${reminder.interviewerEmail}:`,
              err
            )
          );
        }
      }
    }

    // Schedule new reminders 10 minutes before the interview
    const reminderTime = new Date(interviewData.scheduledDate);
    reminderTime.setMinutes(reminderTime.getMinutes() - 10);

    const now = new Date();
    if (reminderTime > now) {
      if (interviewData.interviewerId?.length) {
        for (const interviewer of interviewData.interviewerId) {
          if (interviewer.email) {
            try {
              const result = await sendInterviewReminder(
                interviewData,
                interviewer.email,
                meetLink,
                reminderTime
              );

              if (result.success && result.scheduled) {
                reminders.push({
                  interviewerEmail: interviewer.email,
                  scheduledMessageId: result.scheduledMessageId,
                  scheduledTime: reminderTime,
                  status: "scheduled",
                });
              }
            } catch (err) {
              console.error(
                `Failed to schedule reminder for ${interviewer.email}:`,
                err
              );
            }
          }
        }
      }
    } else {
      // If the reminder time is already passed (interview is very soon),
      // we could send an immediate reminder or just skip it.
      // Given the user experience, an immediate reminder is probably better.
      if (interviewData.interviewerId?.length) {
        for (const interviewer of interviewData.interviewerId) {
          if (interviewer.email) {
            await sendInterviewReminder(
              interviewData,
              interviewer.email,
              meetLink
            ).catch((err) =>
              console.error(`Failed to send immediate reminder for ${interviewer.email}:`, err)
            );
          }
        }
      }
    }
  } catch (error) {
    console.error("Error in handleInterviewReminders:", error);
  }

  return reminders;
};

module.exports = {
  sendDirectMessage,
  sendInterviewReminder,
  cancelScheduledReminder,
  handleInterviewReminders,
};
