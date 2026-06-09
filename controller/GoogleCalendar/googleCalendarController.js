const GoogleCalendarService = require("../../google-services/googleCalendarService");

const getCalendarEventsForMonth = async (req, res) => {
  try {
    let { startDate, endDate } = req.query;

    // If no startDate or endDate provided, use current month's start and end
    if (!startDate || !endDate) {
      const now = new Date();
      const year = now.getUTCFullYear();
      const month = now.getUTCMonth(); // 0-based month
      startDate = new Date(Date.UTC(year, month, 1, 0, 0, 0)).toISOString();
      // Last day of month: month + 1, day 0 gives last day of current month
      endDate = new Date(
        Date.UTC(year, month + 1, 0, 23, 59, 59)
      ).toISOString();
    }

    // Use the GoogleCalendarService's calendar client to list events
    const events = await GoogleCalendarService.withTokenRefresh(async () => {
      const response = await GoogleCalendarService.calendar.events.list({
        calendarId: "primary",
        timeMin: startDate,
        timeMax: endDate,
        singleEvents: true,
        orderBy: "startTime",
      });
      return response.data.items || [];
    });

    return res.status(200).json({
      success: true,
      events,
    });
  } catch (error) {
    console.error("Error fetching calendar events:", error);
    // Additional detailed logging
    if (error.response && error.response.data) {
      console.error("Google API response error data:", error.response.data);
    }
    return res.status(500).json({
      success: false,
      message: "Failed to fetch calendar events",
      error: error.message,
    });
  }
};

module.exports = {
  getCalendarEventsForMonth,
};
