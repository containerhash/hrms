const { google } = require("googleapis");
const { sendSlackNotification, sendEmail } = require("../Utils/notify");
const { handleInterviewReminders, cancelScheduledReminder } = require("../Utils/slackService");
const googleAuthService = require("./googleAuthService");
const Interview = require("../model/Interview/Interview"); // Corrected path to Interview model
require("dotenv").config();

// Helper to validate required interview fields
function validateInterviewData(interviewData, context = "Interview Event") {
  const missingFields = [];
  // Applicant
  if (!interviewData.applicantId || !interviewData.applicantId._id)
    missingFields.push("applicantId");
  if (!interviewData.applicantId || !interviewData.applicantId.fullName)
    missingFields.push("applicantFullName");
  if (!interviewData.applicantId || !interviewData.applicantId.email)
    missingFields.push("applicantEmail");
  // Job
  if (!interviewData.jobId || !interviewData.jobId._id)
    missingFields.push("jobId");
  if (!interviewData.jobId || !interviewData.jobId.title)
    missingFields.push("jobTitle");
  // Interviewers: allow either internal interviewer objects or attendeeEmails (for externals)
  const hasInternal = Array.isArray(interviewData.interviewerId) && interviewData.interviewerId.length > 0;
  const hasAttendees = Array.isArray(interviewData.attendeeEmails) && interviewData.attendeeEmails.length > 0;
  if (!hasInternal && !hasAttendees) {
    missingFields.push("interviewers");
  } else if (hasInternal) {
    for (const interviewer of interviewData.interviewerId) {
      if (!interviewer._id) missingFields.push("interviewerId._id");
      if (!interviewer.employeeName)
        missingFields.push("interviewerId.employeeName");
      if (!interviewer.email) missingFields.push("interviewerId.email");
    }
  }
  // Core fields
  if (!interviewData.interviewRound) missingFields.push("interviewRound");
  if (!interviewData.scheduledDate) missingFields.push("scheduledDate");
  if (!interviewData.medium) missingFields.push("medium");
  if (!interviewData.status) missingFields.push("status");
  // Optional: virtualLink, predefinedQuestions, AdminNotes
  if (missingFields.length > 0) {
    console.error(`Missing required fields for ${context}:`, missingFields);
    throw new Error(
      `Missing required fields for ${context}: ${missingFields.join(", ")}`
    );
  }
}

class GoogleCalendarService {
  constructor() {
    this.oauth2Client = googleAuthService.oauth2Client;
    this.calendar = google.calendar({ version: "v3", auth: this.oauth2Client });
  }

  // Helper method to handle token refresh and retry operations
  async withTokenRefresh(operation) {
    try {
      return await operation();
    } catch (error) {
      if (error.code === 401) {
        // Unauthorized error
        // Try to refresh the token
        const refreshed = await googleAuthService.refreshAccessToken();
        if (refreshed) {
          // Retry the operation with new token
          return await operation();
        }
      }
      throw error;
    }
  }

  // Helper method to create email template
  createEmailTemplate(subject, content) {
    return `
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
          .button { 
            display: inline-block; 
            padding: 10px 20px; 
            background-color: #007bff; 
            color: white; 
            text-decoration: none; 
            border-radius: 5px; 
            margin-top: 15px; 
          }
          .details { margin: 20px 0; }
          .details li { margin-bottom: 10px; }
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
    `;
  }

  async createInterviewEvent(interviewData, sendNotification = false) {
    // Strictly validate all required fields before proceeding
    validateInterviewData(interviewData, "Google Calendar Event Creation");
    return this.withTokenRefresh(async () => {
      try {
        // Build resume and cover letter links using the new proxy route
        let resumeLink = "";
        let coverLetterLink = "";
        if (interviewData.applicantId) {
          const baseUrl = process.env.URL || "";
          const apiBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
          resumeLink = `${apiBase}api/applicant/resume/${interviewData.applicantId._id || interviewData.applicantId}`;
          
          // Add cover letter link if available
          if (interviewData.applicantId?.coverletter || interviewData.applicantCoverLetter) {
            coverLetterLink = `${apiBase}api/applicant/coverletter/${interviewData.applicantId._id || interviewData.applicantId}`;
          }
        } else {
          console.log("Resume/Cover letter data missing:", {
            hasApplicantResume: !!interviewData.applicantResume,
            hasApplicantCoverLetter: !!interviewData.applicantCoverLetter,
          });
        }
        const internalNames = Array.isArray(interviewData.interviewerId) && interviewData.interviewerId.length > 0
          ? interviewData.interviewerId.map((id) => id.employeeName).filter(Boolean)
          : [];
        const externalEmailsForDesc = Array.isArray(interviewData.externalInterviewers)
          ? interviewData.externalInterviewers
          : [];
        const interviewerLine = [...internalNames, ...externalEmailsForDesc].length > 0
          ? [...internalNames, ...externalEmailsForDesc].join(", ")
          : "-";

        const event = {
          summary: `Interview: ${interviewData.interviewRound || ""} - ${interviewData.applicantId?.fullName || ""}`,
          description: `Interview Details:
- Position: ${interviewData.jobId?.title || interviewData.jobTitle || " "}
- Applicant: ${interviewData.applicantId?.fullName || " "}
- Round: ${interviewData.interviewRound || " "}
- Resume: ${resumeLink || " "}
${coverLetterLink ? `- Cover Letter: ${coverLetterLink}` : ""}
- Interviewers: ${interviewerLine}`,
          start: {
            dateTime: interviewData.scheduledDate,
            timeZone: "UTC",
          },
          end: {
            dateTime: new Date(
              new Date(interviewData.scheduledDate).getTime() + 60 * 60 * 1000
            ).toISOString(), // 1 hour duration
            timeZone: "UTC",
          },
          attendees: sendNotification
            ? [
              // Prefer attendeeEmails if provided (external + internal combined)
              ...(
                Array.isArray(interviewData.attendeeEmails)
                  ? interviewData.attendeeEmails.map((email) => ({ email }))
                  : (Array.isArray(interviewData.interviewerId)
                    ? interviewData.interviewerId.map((id) => ({ email: id.email }))
                    : [])
              ),
              { email: interviewData.applicantId?.email || interviewData.applicantEmail },
            ]
              .filter((a) => a && a.email)
              .reduce((acc, curr) => {
                // de-duplicate by email
                if (!acc.find((x) => x.email === curr.email)) acc.push(curr);
                return acc;
              }, [])
            : [],
          conferenceData: {
            createRequest: {
              requestId: `${Date.now()}-${interviewData.applicantEmail}`,
              conferenceSolutionKey: { type: "hangoutsMeet" },
            },
          },
          visibility: "default", // Anyone with link can join
          guestsCanInviteOthers: true,
          guestsCanModify: false,
          guestsCanSeeOtherGuests: true,
          reminders: sendNotification
            ? {
              useDefault: false,
              overrides: [
                { method: "email", minutes: 24 * 60 }, // 1 day before
                { method: "popup", minutes: 30 }, // 30 minutes before
              ],
            }
            : {
              useDefault: false,
              overrides: [],
            },
        };

        const calendarResponse = await this.calendar.events.insert({
          calendarId: "primary",
          resource: event,
          conferenceDataVersion: 1,
          sendUpdates: sendNotification ? "all" : "none",
        });

        // Handle Slack notifications and reminders
        try {
          // Send immediate notification
          const slackMsg = `You have a new interview scheduled:\n- Round: ${interviewData.interviewRound || "Interview"}\n- Applicant: ${interviewData.applicantId?.fullName || "-"}\n- Position: ${interviewData.jobId?.title || interviewData.jobTitle || "-"}\n- Date & Time: ${new Date(interviewData.scheduledDate).toLocaleString()}\n- Meeting Link: ${calendarResponse.data.hangoutLink || "N/A"}${resumeLink ? `\n- Resume: ${resumeLink}` : ""}${coverLetterLink ? `\n- Cover Letter: ${coverLetterLink}` : ""}`;

          const slackUserEmails = Array.isArray(interviewData.interviewerId)
            ? interviewData.interviewerId.map((interviewer) => interviewer.email).filter(Boolean)
            : [];

          if (slackUserEmails.length > 0) {
            await sendSlackNotification(slackMsg, false, slackUserEmails, []);
          }

          // Handle reminders (this will cancel any existing ones)
          const slackReminders = await handleInterviewReminders(
            interviewData,
            calendarResponse.data.hangoutLink
          );

          // Update interview with new reminder info if we have an ID
          if (interviewData._id) {
            await Interview.findByIdAndUpdate(interviewData._id, {
              $set: { slackReminders }
            }).exec();
          }
        } catch (slackError) {
          console.error("Error in Slack notifications:", slackError);
          // Continue with the main flow even if Slack notifications fail
        }

        // Send email notifications if sendNotification is true
        if (sendNotification) {
          try {
            await this.sendInterviewNotification(
              interviewData,
              calendarResponse.data.hangoutLink,
              false, // isUpdate = false for new interview
              true // sendNotification = true
            );
          } catch (emailError) {
            console.error("Error sending email notification:", emailError);
            // Continue even if email sending fails
          }
        }

        return {
          eventId: calendarResponse.data.id,
          meetLink: calendarResponse.data.hangoutLink,
          eventData: calendarResponse.data,
        };
      } catch (error) {
        console.error("Error creating calendar event:", error);
        throw error;
      }
    });
  }

  async updateInterviewEvent(eventId, interviewData, sendNotification = false) {
    // Strictly validate all required fields before proceeding
    validateInterviewData(interviewData, "Google Calendar Event Update");
    return this.withTokenRefresh(async () => {
      try {
        // Build resume and cover letter links using the new proxy route
        let resumeLink = "";
        let coverLetterLink = "";
        if (interviewData.applicantId) {
          const baseUrl = process.env.URL || "";
          const apiBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
          resumeLink = `${apiBase}api/applicant/resume/${interviewData.applicantId._id || interviewData.applicantId}`;
          
          // Add cover letter link if available
          if (interviewData.applicantId?.coverletter || interviewData.applicantCoverLetter) {
            coverLetterLink = `${apiBase}api/applicant/coverletter/${interviewData.applicantId._id || interviewData.applicantId}`;
          }
        }
        const existingEvent = await this.calendar.events.get({
          calendarId: "primary",
          eventId,
        });

        const internalNamesU = Array.isArray(interviewData.interviewerId) && interviewData.interviewerId.length > 0
          ? interviewData.interviewerId.map((id) => id.employeeName).filter(Boolean)
          : [];
        const externalEmailsForDescU = Array.isArray(interviewData.externalInterviewers)
          ? interviewData.externalInterviewers
          : [];
        const interviewerLineU = [...internalNamesU, ...externalEmailsForDescU].length > 0
          ? [...internalNamesU, ...externalEmailsForDescU].join(", ")
          : "-";

        const event = {
          summary: `Interview: ${interviewData.interviewRound} - ${interviewData.applicantId?.fullName || ""}`,
          description: `Interview Details:
- Position: ${interviewData.jobId?.title || interviewData.jobTitle || " "}
- Applicant: ${interviewData.applicantId?.fullName || " "}
- Round: ${interviewData.interviewRound}
- Resume: ${resumeLink}
${coverLetterLink ? `- Cover Letter: ${coverLetterLink}` : ""}
- Interviewers: ${interviewerLineU}`,
          start: {
            dateTime: interviewData.scheduledDate,
            timeZone: "UTC",
          },
          end: {
            dateTime: new Date(
              new Date(interviewData.scheduledDate).getTime() + 60 * 60 * 1000
            ).toISOString(),
            timeZone: "UTC",
          },
          attendees: sendNotification
            ? [
              ...(
                Array.isArray(interviewData.attendeeEmails)
                  ? interviewData.attendeeEmails.map((email) => ({ email }))
                  : (Array.isArray(interviewData.interviewerId)
                    ? interviewData.interviewerId.map((id) => ({ email: id.email }))
                    : [])
              ),
              { email: interviewData.applicantId?.email },
            ]
              .filter((a) => a && a.email)
              .reduce((acc, curr) => {
                if (!acc.find((x) => x.email === curr.email)) acc.push(curr);
                return acc;
              }, [])
            : existingEvent.data.attendees,
          conferenceData: existingEvent.data.conferenceData,
          reminders: sendNotification
            ? {
              useDefault: false,
              overrides: [
                { method: "email", minutes: 24 * 60 }, // 1 day before
                { method: "popup", minutes: 30 }, // 30 minutes before
              ],
            }
            : existingEvent.data.reminders,
        };

        const calendarResponse = await this.calendar.events.update({
          calendarId: "primary",
          eventId,
          resource: event,
          conferenceDataVersion: 1,
          sendUpdates: sendNotification ? "all" : "none",
        });

        // Handle Slack notifications and reminders
        try {
          // Send immediate notification
          const slackMsg = `Interview schedule updated:\n- Round: ${interviewData.interviewRound || "Interview"}\n- Applicant: ${interviewData.applicantId?.fullName || "-"
            }\n- Position: ${interviewData.jobId?.title || interviewData.jobTitle || "-"}\n- Date & Time: ${new Date(interviewData.scheduledDate).toLocaleString()}\n- Meeting Link: ${calendarResponse.data.hangoutLink || "N/A"}${resumeLink ? `\n- Resume: ${resumeLink}` : ""}${coverLetterLink ? `\n- Cover Letter: ${coverLetterLink}` : ""}`;

          const slackUserEmails = interviewData.interviewerId
            .map((interviewer) => interviewer.email)
            .filter((email) => email);

          if (slackUserEmails.length > 0) {
            await sendSlackNotification(slackMsg, false, slackUserEmails, []);
          }

          // Get existing interview to handle reminders
          const existingInterview = await Interview.findById(interviewData._id).lean().exec();

          // Handle reminders (this will cancel any existing ones)
          const slackReminders = await handleInterviewReminders(
            interviewData,
            calendarResponse.data.hangoutLink,
            existingInterview
          );

          // Update interview with new reminder info
          if (interviewData._id) {
            await Interview.findByIdAndUpdate(interviewData._id, {
              $set: { slackReminders }
            }).exec();
          }
        } catch (slackError) {
          console.error("Error in Slack notifications:", slackError);
          // Continue with the main flow even if Slack notifications fail
        }

        // Send email notifications if sendNotification is true
        if (sendNotification) {
          try {
            await this.sendInterviewNotification(
              interviewData,
              calendarResponse.data.hangoutLink,
              true,
              true
            );
          } catch (emailError) {
            console.error("Error sending email notification:", emailError);
          }
        }

        return {
          eventId: calendarResponse.data.id,
          meetLink: calendarResponse.data.hangoutLink,
          eventData: calendarResponse.data,
        };
      } catch (error) {
        console.error("Error updating calendar event:", error);
        throw error;
      }
    });
  }

  async cancelInterviewEvent(eventId, interviewData = null) {
    return this.withTokenRefresh(async () => {
      try {
        // Cancel any scheduled Slack reminders
        if (interviewData?.slackReminders?.length) {
          for (const reminder of interviewData.slackReminders) {
            if (reminder.status === 'scheduled' && reminder.scheduledMessageId) {
              await cancelScheduledReminder(
                reminder.interviewerEmail,
                reminder.scheduledMessageId
              ).catch(err => {
                console.error('Error cancelling reminder:', err);
              });
            }
          }

          // Update interview to mark reminders as cancelled
          if (interviewData._id) {
            await Interview.findByIdAndUpdate(interviewData._id, {
              $set: {
                'slackReminders.$[].status': 'cancelled',
                status: 'cancelled'
              }
            }).exec();
          }
        }

        // First check if the event exists
        try {
          await this.calendar.events.get({
            calendarId: "primary",
            eventId: eventId,
          });
        } catch (error) {
          if (error.code === 404) {
            // Event doesn't exist, consider it as deleted
            return { status: 204, success: true };
          }
          throw error;
        }

        // If event exists, delete it
        const response = await this.calendar.events.delete({
          calendarId: "primary",
          eventId: eventId,
          sendUpdates: "all", // Notify all attendees
        });

        // Send Slack notification to interviewers if interviewData is provided
        if (interviewData && interviewData.interviewerId) {
          try {
            const message = `Interview cancelled:
- Round: ${interviewData.interviewRound}
- Applicant: ${interviewData.applicantId?.fullName || ""}
- Position: ${interviewData.jobId?.title || interviewData.jobTitle || " "}
- Originally Scheduled Date & Time: ${new Date(interviewData.scheduledDate).toLocaleString()}`;

            // Extract Slack user emails from interviewer data
            const slackUserEmails = interviewData.interviewerId
              .map((interviewer) => interviewer.email)
              .filter((email) => email); // Filter out undefined/null

            if (slackUserEmails.length > 0) {
              await sendSlackNotification(message, false, slackUserEmails, []);
            }
          } catch (slackError) {
            console.error("Error sending Slack notification:", slackError);
            // Do not throw error to avoid blocking main flow
          }
        }

        // Return the response status
        return {
          status: response.status,
          success: response.status === 204,
        };
      } catch (error) {
        console.error("Error canceling calendar event:", error);
        throw error;
      }
    });
  }

  async sendInterviewNotification(
    interviewData,
    meetLink,
    isUpdate = false,
    sendNotification = false
  ) {
    if (!sendNotification) {
      console.log("Notifications disabled, skipping email sending");
      return;
    }

    try {
      const safeRoundLabel = interviewData.interviewRound || "Interview";
      const subject = isUpdate
        ? `Interview Schedule Updated: ${safeRoundLabel}`
        : `Interview Invitation: ${safeRoundLabel}`;

      // Build resume and cover letter links using the new proxy route
      let resumeLink = "";
      let coverLetterLink = "";
      if (interviewData.applicantId) {
        const baseUrl = process.env.URL || "";
        const apiBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
        resumeLink = `${apiBase}api/applicant/resume/${interviewData.applicantId._id || interviewData.applicantId}`;
        
        // Add cover letter link if available
        if (interviewData.applicantId?.coverletter || interviewData.applicantCoverLetter) {
          coverLetterLink = `${apiBase}api/applicant/coverletter/${interviewData.applicantId._id || interviewData.applicantId}`;
        }
      }

      // Send to applicant
      const applicantName = interviewData.applicantId?.fullName || "Applicant";
      const applicantContent = `
        <h2>${subject}</h2>
        <p>Dear ${applicantName},</p> <br>
        <p>Thank you for applying for the ${interviewData.jobId?.title || interviewData.jobTitle || "Job "} position at Virtuosway. We are pleased to inform you that you have been shortlisted for the next stage of our recruitment process.</p>
        <p>We would like to invite you to attend an interview with our team. Please find the interview details below:</p>
        <div class="details">
          <ul>
            <li><strong>Date:</strong> ${new Date(interviewData.scheduledDate).toLocaleDateString()}</li>
            <li><strong>Time:</strong> ${new Date(interviewData.scheduledDate).toLocaleTimeString()}</li>
            <li><strong>Mode:</strong> ${interviewData.medium === "Virtual" ? "Online – Google Meet" : "In-person"}</li>
            <li><strong>Location/Link:</strong> ${interviewData.medium === "Virtual" ? `<a href="${meetLink}" class="button">Meeting Link</a>` : "To be provided"}</li>
            ${resumeLink ? `<li><strong>Resume:</strong> <a href="${resumeLink}" class="button">View Resume</a></li>` : ""}
            ${coverLetterLink ? `<li><strong>Cover Letter:</strong> <a href="${coverLetterLink}" class="button">View Cover Letter</a></li>` : ""}
          </ul>
        </div>
        <p>${interviewData.medium === "Virtual" ? "Kindly confirm your availability by Accepting your calendar invite." : "Kindly confirm your availability by replying to this email."}</p>
        <p>If you have any questions or need to reschedule, feel free to contact us at <a href="mailto:hr@virtuosway.com">hr@virtuosway.com</a> or 01-5911890/01-4581798.</p>
        <p>We look forward to speaking with you!</p>
        <p>Best regards,<br>HRD</p>
      `;

      console.log(
        "Sending email to applicant:",
        interviewData.applicantId.email
      );
      try {
        await sendEmail(
          subject,
          this.createEmailTemplate(subject, applicantContent),
          [interviewData.applicantId.email],
          true,
          false,
          [],
          ["hr@virtuosway.com"]
        );
        console.log("Successfully sent email to applicant");
      } catch (error) {
        console.error("Error sending email to applicant:", error);
      }

      // Send to interviewers (internal + external)
      const internalInterviewers = Array.isArray(interviewData.interviewerId) ? interviewData.interviewerId : [];
      const externalEmails = Array.isArray(interviewData.externalInterviewers) ? interviewData.externalInterviewers : [];

      // Internal interviewers with names
      for (const interviewer of internalInterviewers) {
        const interviewerContent = `
          <h2>${subject}</h2>
          <p>Dear ${interviewer.employeeName || "Interviewer"},</p> 
          <p>You have been assigned to conduct a ${interviewData.interviewRound || "Interview"} interview for the position of ${interviewData.jobId?.title || interviewData.jobTitle || "-"}.</p>
          <div class="details">
            <h3>Interview Details:</h3>
            <ul>
              <li><strong>Applicant:</strong> ${interviewData.applicantId?.fullName || "-"}</li>
              <li><strong>Date & Time:</strong> ${new Date(interviewData.scheduledDate).toLocaleString()}</li>
              <li><strong>Medium:</strong> ${interviewData.medium}</li>
              ${interviewData.medium === "Virtual" ? `<li><strong>Meeting Link:</strong> <a href="${meetLink}" class="button">Join Meeting</a></li>` : ""}
              ${resumeLink ? `<li><strong>Resume:</strong> <a href="${resumeLink}" class="button">View Resume</a></li>` : ""}
              ${coverLetterLink ? `<li><strong>Cover Letter:</strong> <a href="${coverLetterLink}" class="button">View Cover Letter</a></li>` : ""}
            </ul>
          </div>
          <p>Please make sure to be available at the scheduled time.</p>
          <p>Best regards,<br>HRD</p>
        `;

        await sendEmail(
          subject,
          this.createEmailTemplate(subject, interviewerContent),
          [interviewer.email],
          true,
          false
        );
        console.log(`Successfully sent email to internal interviewer: ${interviewer.email}`);
      }

      // External interviewers without names
      for (const email of externalEmails) {
        const externalContent = `
          <h2>${subject}</h2>
          <p>Dear Interviewer,</p>
          <p>You have been invited to a ${interviewData.interviewRound || "Interview"} for the position of ${interviewData.jobId?.title || interviewData.jobTitle || "-"}.</p>
          <div class="details">
            <h3>Interview Details:</h3>
            <ul>
              <li><strong>Applicant:</strong> ${interviewData.applicantId?.fullName || "-"}</li>
              <li><strong>Date & Time:</strong> ${new Date(interviewData.scheduledDate).toLocaleString()}</li>
              <li><strong>Medium:</strong> ${interviewData.medium}</li>
              ${interviewData.medium === "Virtual" ? `<li><strong>Meeting Link:</strong> <a href="${meetLink}" class="button">Join Meeting</a></li>` : ""}
              ${resumeLink ? `<li><strong>Resume:</strong> <a href="${resumeLink}" class="button">View Resume</a></li>` : ""}
              ${coverLetterLink ? `<li><strong>Cover Letter:</strong> <a href="${coverLetterLink}" class="button">View Cover Letter</a></li>` : ""}
            </ul>
          </div>
          <p>Please make sure to be available at the scheduled time.</p>
          <p>Best regards,<br>HRD</p>
        `;
        await sendEmail(
          subject,
          this.createEmailTemplate(subject, externalContent),
          [email],
          true,
          false
        );
        console.log(`Successfully sent email to external interviewer: ${email}`);
      }
    } catch (error) {
      console.error("Error sending interview notification:", error);
      // Don't throw the error to prevent blocking the main flow
    }
  }

  async sendCancellationNotification(interviewData, sendNotification = false) {
    if (!sendNotification) return; // Skip if notifications are disabled

    try {
      const subject = `Interview Cancelled: ${interviewData.interviewRound} Round`;

      const applicantName = interviewData.applicantId?.fullName || "Applicant";
      const htmlContent = `
        <h2>${subject}</h2>
        <p>Dear ${applicantName},</p>
        <p>Your ${interviewData.interviewRound} interview scheduled for ${new Date(interviewData.scheduledDate).toLocaleString()} has been cancelled.</p>
        <p>We will contact you soon with a new schedule.</p>
        <p>Best regards,<br>HRD</p>
      `;

      // Send to applicant
      console.log(
        "Sending cancellation email to applicant:",
        interviewData.applicantId.email
      );
      try {
        await sendEmail(
          subject,
          this.createEmailTemplate(subject, htmlContent),
          [interviewData.applicantId.email],
          true,
          false,
          [],
          ["hr@virtuosway.com"]
        );
      } catch (error) {
        console.error("Error sending cancellation email to applicant:", error);
      }

      // Send to interviewers
      for (const interviewer of interviewData.interviewerId) {
        const interviewerContent = `
          <h2>${subject}</h2>
          <p>Dear ${interviewer.employeeName},</p>
          <p>The ${interviewData.interviewRound} interview with ${interviewData.applicantId?.fullName || ""
          } scheduled for ${new Date(interviewData.scheduledDate).toLocaleString()} has been cancelled.</p>
          <p>You will be notified when a new schedule is arranged.</p>
          <p>Best regards,<br>HRD</p>
        `;

        await sendEmail(
          subject,
          this.createEmailTemplate(subject, interviewerContent),
          [interviewer.email],
          true,
          false
        );
      }
    } catch (error) {
      console.error("Error sending cancellation notification:", error);
      // Don't throw the error to prevent blocking the main flow
    }
  }
  async sendPhysicalInterviewNotification(interviewData, isUpdate = false, sendNotification = false) {
    if (!sendNotification) return;

    try {
      // 1. Prepare Slack Message
      let resumeLink = "";
      let coverLetterLink = "";
      if (interviewData.applicantId) {
        const baseUrl = process.env.URL || "";
        const apiBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
        resumeLink = `${apiBase}api/applicant/resume/${interviewData.applicantId._id || interviewData.applicantId}`;
        
        // Add cover letter link if available
        if (interviewData.applicantId?.coverletter || interviewData.applicantCoverLetter) {
          coverLetterLink = `${apiBase}api/applicant/coverletter/${interviewData.applicantId._id || interviewData.applicantId}`;
        }
      }

      const context = isUpdate ? "Interview schedule updated" : "You have a new interview scheduled";
      const slackMsg = `${context}:\n- Round: ${interviewData.interviewRound || "Interview"}\n- Applicant: ${interviewData.applicantId?.fullName || "-"
        }\n- Position: ${interviewData.jobId?.title || interviewData.jobTitle || "-"}\n- Date & Time: ${new Date(interviewData.scheduledDate).toLocaleString()}\n- Mode: In-Person${resumeLink ? `\n- Resume: ${resumeLink}` : ""}${coverLetterLink ? `\n- Cover Letter: ${coverLetterLink}` : ""}`;

      const slackUserEmails = Array.isArray(interviewData.interviewerId)
        ? interviewData.interviewerId.map((interviewer) => interviewer.email).filter(Boolean)
        : [];

      if (slackUserEmails.length > 0) {
        try {
          await sendSlackNotification(slackMsg, false, slackUserEmails, []);
        } catch (slackError) {
          console.error("Error sending Slack notification in physical interview:", slackError);
        }
      }

      // 2. Handle Reminders
      let existingInterview = null;
      if (interviewData._id && isUpdate) {
        existingInterview = await Interview.findById(interviewData._id).lean().exec();
      }

      const slackReminders = await handleInterviewReminders(
        interviewData,
        null, // No meet link
        existingInterview
      );

      // Save reminders to DB if we have an ID
      if (interviewData._id) {
        await Interview.findByIdAndUpdate(interviewData._id, {
          $set: { slackReminders }
        }).exec();
      }

      // 3. Send Email
      await this.sendInterviewNotification(
        interviewData,
        null, // No meet link
        isUpdate,
        true
      );

    } catch (error) {
      console.error("Error in sendPhysicalInterviewNotification:", error);
    }
  }
}

module.exports = new GoogleCalendarService();
