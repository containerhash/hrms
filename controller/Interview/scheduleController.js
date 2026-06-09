const Schedule = require("../../model/Interview/Schedule");
const googleCalendarService = require("../../google-services/googleCalendarService");

//  Create Schedule
const createSchedule = async (req, res) => {
  try {
    const scheduleData = {
      ...req.body,
      scheduledBy: req.user._id,
    };

    const schedule = await Schedule.create(scheduleData);
    res.status(201).json(schedule);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

//  Get All Schedules
const getAllSchedules = async (req, res) => {
  try {
    const schedules = await Schedule.find().populate(
      "interviewId scheduledBy interviewerId"
    );
    res.status(200).json(schedules);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

//  Get Schedule by Interview ID
const getScheduleByInterview = async (req, res) => {
  try {
    const schedule = await Schedule.find({
      interviewId: req.params.interviewId,
    }).populate("interviewId scheduledBy interviewerId");
    if (!schedule.length)
      return res.status(404).json({ message: "No schedule found" });

    res.status(200).json(schedule);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Update Schedule
const updateSchedule = async (req, res) => {
  try {
    const schedule = await Schedule.findById(req.params.id);
    if (!schedule) {
      return res.status(404).json({ message: "Schedule not found" });
    }

    // If schedule has a Google Calendar event and the date is being updated
    if (schedule.googleEventId && req.body.scheduledDate) {
      try {
        const updatedEvent = await googleCalendarService.updateInterviewEvent(
          schedule.googleEventId,
          {
            scheduledDate: req.body.scheduledDate,
            interviewId: schedule.interviewId,
          }
        );

        // Update schedule with new calendar details
        schedule.meetLink = updatedEvent.meetLink;
        schedule.calendarEventData = updatedEvent.eventData;
      } catch (calendarError) {
        console.error("Error updating calendar event:", calendarError);
        // Continue with the response even if calendar update fails
      }
    }

    // Update other schedule fields
    Object.assign(schedule, req.body);
    await schedule.save();

    res.status(200).json(schedule);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

//  Delete Schedule
const deleteSchedule = async (req, res) => {
  try {
    const schedule = await Schedule.findById(req.params.id);
    if (!schedule) {
      return res.status(404).json({ message: "Schedule not found" });
    }

    // If schedule has a Google Calendar event, delete it
    if (schedule.googleEventId) {
      try {
        await googleCalendarService.cancelInterviewEvent(
          schedule.googleEventId
        );
      } catch (calendarError) {
        console.error("Error deleting calendar event:", calendarError);
        // Continue with the response even if calendar deletion fails
      }
    }

    await Schedule.findByIdAndDelete(req.params.id);
    res.status(200).json({ message: "Schedule deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

module.exports = {
  createSchedule,
  getAllSchedules,
  getScheduleByInterview,
  updateSchedule,
  deleteSchedule,
};
