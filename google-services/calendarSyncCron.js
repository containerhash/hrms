const GoogleCalendarService = require("./googleCalendarService");
const Schedule = require("../model/Interview/Schedule");
const Interview = require("../model/Interview/Interview");
const Logger = require("../../logger")("calendarSyncCron.js");

const autoMarkPastInterviewsAsCompleted = async () => {
  try {
    const now = new Date();
    // Find all scheduled/rescheduled/pending interviews whose scheduledDate is in the past
    const pastInterviews = await Interview.find({
      status: { $in: ["Scheduled", "Rescheduled", "Pending"] },
      scheduledDate: { $lte: now },
    });

    let completedCount = 0;
    for (const interview of pastInterviews) {
      interview.status = "Completed";
      // Track auto-completion in interview
      interview.autoCompleted = true;
      await interview.save();

      // Find the corresponding Schedule record and update its status too
      const schedule = await Schedule.findOne({ interviewId: interview._id });
      if (schedule) {
        schedule.status = "Completed";
        await schedule.save();
      }
      completedCount++;
      Logger.printInfo(
        `Auto-completed Interview ID: ${interview.interviewId} (Scheduled Date: ${interview.scheduledDate} has passed)`
      );
    }
    return completedCount;
  } catch (error) {
    Logger.printError("Failed to auto-mark past interviews as completed:", error);
    return 0;
  }
};

const syncGoogleCalendarEvents = async () => {
  try {
    Logger.printInfo("Starting Google Calendar Reverse Sync...");

    // 1. First, auto-mark any past interviews as Completed
    const autoCompletedCount = await autoMarkPastInterviewsAsCompleted();
    if (autoCompletedCount > 0) {
      Logger.printInfo(`Auto-completed ${autoCompletedCount} past interviews from DB.`);
    }

    // 2. Fetch events updated in the last 72 hours
    const now = new Date();
    const updatedMin = new Date(now.getTime() - 72 * 60 * 60 * 1000).toISOString();

    const updatedEvents = await GoogleCalendarService.withTokenRefresh(async () => {
      const response = await GoogleCalendarService.calendar.events.list({
        calendarId: "primary",
        updatedMin,
        singleEvents: true,
        showDeleted: true,
      });
      return response.data.items || [];
    });

    if (updatedEvents.length === 0) {
      Logger.printInfo("No calendar events updated in the last 72 hours.");
      return { success: true, count: autoCompletedCount };
    }

    Logger.printInfo(`Found ${updatedEvents.length} updated events in Google Calendar.`);
    let syncedCount = 0;

    for (const event of updatedEvents) {
      // Find the corresponding Schedule record
      const schedule = await Schedule.findOne({ googleEventId: event.id });
      
      // If no schedule found, this event was created outside HRMS. We safely ignore it.
      if (!schedule) continue;

      const interview = await Interview.findById(schedule.interviewId);
      if (!interview) continue;

      let changed = false;

      // Check if event was cancelled in Google Calendar
      if (event.status === "cancelled") {
        if (interview.status !== "Cancelled") {
          interview.status = "Cancelled";
          schedule.status = "Cancelled";
          changed = true;
          Logger.printInfo(`Event ${event.id} cancelled in Google Calendar. Updating Interview ${interview.interviewId} to Cancelled.`);
        }
      } else if (event.status === "confirmed") {
        const eventEnd = event.end && event.end.dateTime ? new Date(event.end.dateTime) : null;
        const eventStart = event.start && event.start.dateTime ? new Date(event.start.dateTime) : null;
        
        // Check if the event scheduled time is in the past
        const isPast = (eventEnd && eventEnd < now) || (eventStart && eventStart < now) || (new Date(interview.scheduledDate) < now);

        if (isPast) {
          // If the event has passed, ensure it is marked as Completed
          if (interview.status !== "Completed") {
            interview.status = "Completed";
            schedule.status = "Completed";
            changed = true;
            Logger.printInfo(`Event ${event.id} is in the past. Updating Interview ${interview.interviewId} to Completed.`);
          }
        } else {
          // Event is in the future
          // If status in DB is Cancelled or Completed but active/confirmed in Google Calendar, restore it
          if (interview.status === "Cancelled" || interview.status === "Completed") {
            interview.status = "Scheduled";
            schedule.status = "Scheduled";
            changed = true;
            Logger.printInfo(`Event ${event.id} is active/confirmed in calendar. Restoring Interview ${interview.interviewId} to Scheduled.`);
          }

          // Check if start date has changed
          if (eventStart) {
            const newDate = new Date(eventStart);
            const oldDate = new Date(interview.scheduledDate);
            
            if (newDate.getTime() !== oldDate.getTime()) {
              interview.scheduledDate = newDate;
              // If status is Scheduled, change to Rescheduled
              if (interview.status === "Scheduled") {
                interview.status = "Rescheduled";
                schedule.status = "Rescheduled";
              }
              changed = true;
              Logger.printInfo(`Event ${event.id} rescheduled to ${newDate} in calendar. Updating Interview ${interview.interviewId}.`);
            }
          }
        }
      }

      if (changed) {
        await interview.save();
        await schedule.save();
        syncedCount++;
      }
    }

    Logger.printInfo(`Google Calendar Sync Complete. Synced ${syncedCount} records.`);
    return { success: true, count: syncedCount + autoCompletedCount };

  } catch (error) {
    Logger.printError("Failed to sync Google Calendar events:", error);
    return { success: false, error: error.message };
  }
};

module.exports = {
  syncGoogleCalendarEvents,
  autoMarkPastInterviewsAsCompleted,
};
