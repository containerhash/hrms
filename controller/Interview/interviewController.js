const Interview = require("../../model/Interview/Interview");
const Applicant = require("../../model/Jobs/Applicant");
const Job = require("../../model/Jobs/Job");
const Schedule = require("../../model/Interview/Schedule");
const googleCalendarService = require("../../google-services/googleCalendarService");
const PredefinedQuestions = require("../../model/Interview/PredefinedQuestions");
const AdminNotes = require("../../model/Interview/AdminNotes");
const { Employee } = require("../../model/Employee/Employee");
const Logger = require("../../../logger")("InterviewController");
const mongoose = require("mongoose");

const fixMongooseSequenceCounter = async () => {
  try {
    const lastInterview = await Interview.findOne().sort({ interviewId: -1 });
    const maxId = lastInterview ? lastInterview.interviewId : 0;
    await mongoose.connection.collection("counters").updateOne(
      { id: "interviewId" },
      { $set: { seq: maxId } },
      { upsert: true }
    );
    console.log("Reset counters collection for interviewId to", maxId);
  } catch (err) {
    console.error("Failed to fix mongoose sequence counter:", err);
  }
};

// Helper: ordinal words for round labels (1 -> first, 2 -> second, ...)
function toOrdinal(n) {
  if (!n || n < 1) return "1st";
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

function toOrdinalWord(n) {
  const map = {
    1: "first",
    2: "second",
    3: "third",
    4: "fourth",
    5: "fifth",
    6: "sixth",
    7: "seventh",
    8: "eighth",
    9: "ninth",
    10: "tenth",
  };
  if (!n || n < 1) return "first";
  return map[n] || `${n}th`;
}

// Auto-select applicant when interview is scheduled
const autoSelectApplicant = async (applicantId) => {
  try {
    await Applicant.findByIdAndUpdate(applicantId, { status: "selected" });
    Logger.printInfo(
      `Applicant ${applicantId} status automatically updated to 'Selected' for interview`
    );
  } catch (error) {
    Logger.printError(`Error auto-selecting applicant ${applicantId}:`, error);
  }
};

// Check and update interview statuses
const updateCompletedInterviews = async () => {
  try {
    const now = new Date();

    // Find all scheduled/rescheduled interviews that should be marked as completed
    const interviews = await Interview.find({
      status: { $in: ["Scheduled", "Rescheduled"] },
      scheduledDate: { $lte: now },
      $or: [{ autoCompleted: { $exists: false } }, { autoCompleted: false }],
    });

    const updatePromises = interviews.map(async (interview) => {
      try {
        interview.status = "Completed";
        interview.autoCompleted = true;
        await interview.save();

        // Update corresponding Schedule to Completed as well
        const schedule = await Schedule.findOne({ interviewId: interview._id });
        if (schedule) {
          schedule.status = "Completed";
          await schedule.save();
        }

        Logger.printInfo(
          `Auto-updated interview ${interview._id} to Completed`
        );
        return true;
      } catch (err) {
        Logger.printError(`Error updating interview ${interview._id}:`, err);
        return false;
      }
    });

    await Promise.all(updatePromises);
    return { success: true, updated: updatePromises.length };
  } catch (error) {
    Logger.printError("Error in updateCompletedInterviews:", error);
    return { success: false, error: error.message };
  }
};

// Helper function to validate status
const isValidStatus = (status) => {
  return [
    "Scheduled",
    "Cancelled",
    "Completed",
    "Pending",
    "Rescheduled",
  ].includes(status);
};

// Helper: validate at least one interviewer (internal or external)
const hasAnyInterviewer = (interviewerId, externalInterviewers) => {
  const hasInternal =
    interviewerId && Array.isArray(interviewerId) && interviewerId.length > 0;
  const hasExternal =
    externalInterviewers &&
    Array.isArray(externalInterviewers) &&
    externalInterviewers.length > 0;
  return hasInternal || hasExternal;
};

// Helper function to populate interview data
const populateInterviewData = async (interview) => {
  try {
    if (!interview || !interview.interviewId) {
      throw new Error("Invalid interview data: interviewId is missing");
    }

    const populated = await Interview.findOne({
      interviewId: interview.interviewId,
    })
      .populate("interviewerId", "email employeeName")
      .populate("applicantId", "email fullName resume yearsOfExperience")
      .populate({
        path: "jobId",
        select: "title",
      })
      .exec();

    if (!populated) {
      throw new Error(
        `No interview found with interviewId: ${interview.interviewId}`
      );
    }

    return populated;
  } catch (error) {
    console.error("Error populating interview data:", error);
    throw error; // Re-throw to be handled by the caller
  }
};

// Helper function to retry operations
const retryOperation = async (operation, maxRetries = 3) => {
  let lastError;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;
      console.error(`Attempt ${attempt} failed:`, error);
      if (attempt < maxRetries) {
        // Wait for 1 second before retrying
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
    }
  }
  throw lastError;
};

// Helper function to handle Google Calendar event creation

const handleCalendarEventCreation = async (
  interviewData,
  req,
  sendNotification = false
) => {
  // Ensure we have all required fields
  if (
    !interviewData.applicantId ||
    !interviewData.jobId ||
    !hasAnyInterviewer(
      interviewData.interviewerId,
      interviewData.externalInterviewers
    )
  ) {
    throw new Error("Missing required fields for calendar event creation");
  }

  // Fetch and populate all necessary data
  const [applicant, job, interviewers] = await Promise.all([
    Applicant.findById(interviewData.applicantId)
      .select("email fullName resume coverletter yearsOfExperience")
      .lean(),
    Job.findById(interviewData.jobId).select("title").lean(),
    Employee.find({ _id: { $in: interviewData.interviewerId || [] } })
      .select("email employeeName")
      .lean(),
  ]);

  // Validate all required data exists
  if (!applicant) {
    throw new Error("Applicant not found for calendar event");
  }
  if (!job) {
    throw new Error(
      `Job not found for calendar event (jobId: ${interviewData.jobId})`
    );
  }
  // Internal interviewers may be empty if externalInterviewers provided
  if (
    (!interviewers || interviewers.length === 0) &&
    (!interviewData.externalInterviewers ||
      interviewData.externalInterviewers.length === 0)
  ) {
    throw new Error("No interviewers found for calendar event");
  }

  // Structure the data as expected by googleCalendarService
  const eventData = {
    applicantId: {
      _id: applicant._id,
      fullName: applicant.fullName,
      email: applicant.email,
      resume: applicant.resume,
      coverletter: applicant.coverletter,
    },
    // Add applicantResume and applicantCoverLetter at the root level for googleCalendarService
    applicantResume: applicant.resume,
    applicantCoverLetter: applicant.coverletter,
    jobId: {
      _id: job._id,
      title: job.title,
    },
    interviewerId: interviewers.map((interviewer) => ({
      _id: interviewer._id,
      employeeName: interviewer.employeeName,
      email: interviewer.email,
    })),
    // Backward-compatible label for calendar service
    interviewRound:
      interviewData.interviewRound ||
      req.body.interviewRound ||
      (interviewData.interviewType && interviewData.round
        ? `${toOrdinal(interviewData.round)} round - ${interviewData.interviewType
            .split(" ")
            .map((w) =>
              w.toLowerCase() === "hr"
                ? "HR"
                : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
            )
            .join(" ")}`
        : "Interview"),
    interviewType: interviewData.interviewType,
    round: interviewData.round,
    scheduledDate: interviewData.scheduledDate,
    medium: interviewData.medium,
    status: interviewData.status || "Scheduled",
    virtualLink: interviewData.virtualLink,
  };

  // Add any additional fields from the request body
  if (req.body.notes) {
    eventData.notes = req.body.notes;
  }
  if (req.body.meetingLink) {
    eventData.meetingLink = req.body.meetingLink;
  }

  // Debug log to verify sendNotification value

  // Include external attendees for calendar invite
  if (
    Array.isArray(interviewData.externalInterviewers) &&
    interviewData.externalInterviewers.length > 0
  ) {
    eventData.externalInterviewers = interviewData.externalInterviewers;
    eventData.attendeeEmails = [
      ...interviewers.map((i) => i.email).filter(Boolean),
      ...interviewData.externalInterviewers,
    ];
  } else {
    eventData.attendeeEmails = interviewers.map((i) => i.email).filter(Boolean);
  }

  const result = await googleCalendarService.createInterviewEvent(
    eventData,
    sendNotification
  );

  console.log("Google Calendar service response:", {
    success: !!result,
    eventId: result?.eventId,
  });

  return result;
};

// Helper function to handle Google Calendar event cancellation
const handleCalendarEventCancellation = async (
  interview,
  schedule,
  newStatus,
  sendNotification
) => {
  try {
    // If no schedule exists, just update the interview status
    if (!schedule) {
      interview.status = newStatus;
      interview.virtualLink = null;
      await interview.save();
      return;
    }

    // If schedule exists but no Google event, just update the status
    if (!schedule.googleEventId) {
      schedule.status = newStatus;
      schedule.meetLink = null;
      schedule.calendarEventData = null;
      await schedule.save();

      interview.status = newStatus;
      interview.virtualLink = null;
      await interview.save();
      return;
    }

    // If we have a Google event, try to cancel it
    try {
      const populatedInterview = await Interview.findOne({
        interviewId: interview.interviewId,
      })
        .populate("interviewerId", "email")
        .populate("applicantId", "email")
        .populate("jobId", "title")
        .exec();

      const deletionResult = await googleCalendarService.cancelInterviewEvent(
        schedule.googleEventId
      );

      // Even if deletion fails, we still want to update our records
      if (deletionResult?.success) {
        console.log(
          "Successfully cancelled Google Calendar event:",
          schedule.googleEventId
        );
      } else {
        console.warn(
          "Google Calendar event cancellation may have failed for:",
          schedule.googleEventId
        );
      }

      // Update schedule and interview regardless of Google Calendar result
      schedule.status = newStatus;
      schedule.googleEventId = null;
      schedule.meetLink = null;
      schedule.calendarEventData = null;
      await schedule.save();

      interview.status = newStatus;
      interview.virtualLink = null;
      await interview.save();

      // Send notification if requested and we have the required data
      if (sendNotification && populatedInterview) {
        try {
          await googleCalendarService.sendCancellationNotification(
            populatedInterview,
            sendNotification
          );
        } catch (notifError) {
          console.error(
            "Failed to send cancellation notification:",
            notifError
          );
          // Don't fail the whole operation if notification fails
        }
      }
    } catch (error) {
      console.error(
        "Error during Google Calendar cancellation, but continuing with status update:",
        error
      );
      // Even if Google Calendar fails, we still update our records
      schedule.status = newStatus;
      schedule.googleEventId = null;
      schedule.meetLink = null;
      schedule.calendarEventData = null;
      await schedule.save();

      interview.status = newStatus;
      interview.virtualLink = null;
      await interview.save();
    }
  } catch (error) {
    console.error("Error in handleCalendarEventCancellation:", error);
    // Don't rethrow the error to prevent blocking the update
  }
};

// Create an Interview
const createInterview = async (req, res) => {
  try {
    const {
      applicantId,
      jobId,
      interviewType,
      medium,
      sendNotification = false,
      generateLink,
      status,
      interviewerId,
      externalInterviewers,
      confirmAutoRound,
      date,
      time,
    } = req.body;

    if (!applicantId || !jobId) {
      return res.status(400).json({ error: "Applicant and Job are required" });
    }

    if (status && !isValidStatus(status)) {
      return res.status(400).json({ error: "Invalid status value" });
    }

    if (!hasAnyInterviewer(interviewerId, externalInterviewers)) {
      return res.status(400).json({
        error: "At least one interviewer (internal or external) is required",
      });
    }

    // Require interviewType for new flow; allow legacy fallback if not provided
    if (!interviewType && !req.body.interviewRound) {
      return res.status(400).json({ error: "interviewType is required" });
    }

    // Construct scheduledDate from date and time if scheduledDate is not provided
    let scheduledDate = req.body.scheduledDate;
    if (!scheduledDate && date && time) {
      // Combine date and time to create scheduledDate
      const dateStr = date.bsDate || date.adDate || date;
      const timeStr = time;

      if (dateStr && timeStr) {
        // Try to parse the date and time
        try {
          // Handle different date formats
          let parsedDate;
          if (date.bsDate) {
            // For BS dates, we need to convert to AD or handle appropriately
            // For now, let's try to use the adDate if available
            parsedDate = new Date(date.adDate || dateStr);
          } else {
            parsedDate = new Date(dateStr);
          }

          // Parse time using Date object to safely extract components
          const timeDate = new Date(timeStr);
          if (!isNaN(timeDate.getTime())) {
            parsedDate.setHours(
              timeDate.getHours(),
              timeDate.getMinutes(),
              timeDate.getSeconds(),
              timeDate.getMilliseconds()
            );
          } else {
            // Fallback for HH:MM:SS format if not a full ISO string
            const [hours, minutes, seconds] = timeStr.split(":");
            parsedDate.setHours(
              parseInt(hours) || 0,
              parseInt(minutes) || 0,
              parseInt(seconds) || 0
            );
          }

          if (!isNaN(parsedDate.getTime())) {
            scheduledDate = parsedDate;
          }
        } catch (error) {
          console.error("Error parsing date/time:", error);
        }
      }
    }

    // Validate scheduledDate is required
    if (!scheduledDate) {
      return res.status(400).json({ error: "scheduledDate is required" });
    }

    // Compute suggested round for applicant+job
    const totalExistingCount = await Interview.countDocuments({
      applicantId,
      jobId,
    });
    const suggestedRound = totalExistingCount + 1;

    // Check if same type already exists for confirmation
    const sameTypeCount = await Interview.countDocuments({
      applicantId,
      jobId,
      interviewType,
    });
    if (sameTypeCount >= 1 && confirmAutoRound !== true) {
      const formattedTypeForMsg = interviewType
        .split(" ")
        .map((w) =>
          w.toLowerCase() === "hr"
            ? "HR"
            : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
        )
        .join(" ");
      return res.status(409).json({
        requiresConfirmation: true,
        suggestedRound,
        message: `${formattedTypeForMsg} already exists. Create ${toOrdinal(suggestedRound)} round - ${formattedTypeForMsg}?`,
      });
    }

    // Set interviewRound label for DB storage
    const formattedType = interviewType
      .split(" ")
      .map((w) =>
        w.toLowerCase() === "hr"
          ? "HR"
          : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase()
      )
      .join(" ");
    const interviewRoundLabel = `${toOrdinal(suggestedRound)} round - ${formattedType}`;

    // Avoid duplicate for the same combination (now just based on round for that applicant+job)
    const dup = await Interview.findOne({
      applicantId,
      jobId,
      round: suggestedRound,
    });
    if (dup) {
      return res
        .status(400)
        .json({ error: "Interview already exists for this round" });
    }

    // Virtual interview: Google Calendar must succeed before DB save
    if (medium === "Virtual" && generateLink === true) {
      let calendarEvent;
      try {
        // 1. Create Google Calendar event first using req.body data
        calendarEvent = await handleCalendarEventCreation(
          {
            ...req.body,
            interviewType,
            round: interviewType ? suggestedRound : undefined,
            externalInterviewers,
            scheduledDate, // Use the constructed scheduledDate
          },
          req,
          sendNotification
        );
        // 2. If success, create Interview with calendar info
        const interview = new Interview({
          ...req.body,
          interviewType,
          round: suggestedRound,
          interviewRound: interviewRoundLabel,
          externalInterviewers,
          status: status || "Scheduled",
          virtualLink: calendarEvent.meetLink,
          scheduledDate, // Use the constructed scheduledDate
        });
        await interview.save();

        // 3. Auto-select the applicant
        await autoSelectApplicant(applicantId);

        // 4. Create Schedule with calendar info
        const schedule = new Schedule({
          interviewId: interview._id,
          scheduledBy: req.user._id,
          status: interview.status,
          googleEventId: calendarEvent.eventId,
          meetLink: calendarEvent.meetLink,
          calendarEventData: calendarEvent.eventData,
          reminderSent: sendNotification,
        });
        await schedule.save();

        return res
          .status(201)
          .json({ message: "Interview Created", interview });
      } catch (calendarError) {
        // If we created a calendar event but failed to save to DB, try to delete it
        if (typeof calendarEvent !== 'undefined' && calendarEvent?.eventId) {
          try {
            await googleCalendarService.calendar.events.delete({
              calendarId: "primary",
              eventId: calendarEvent.eventId,
            });
            console.log("Cleaned up Google Calendar event due to DB error");
          } catch (deleteError) {
            console.error("Failed to cleanup Google Calendar event:", deleteError);
          }
        }

        // Calendar failed OR DB save failed with 11000
        console.error("Error inside calendar block:", calendarError);
        if (calendarError.code === 11000) {
          await fixMongooseSequenceCounter();
          return res.status(500).json({
            code: "DUPLICATE_INTERVIEW_ID",
            error: "System sequence error resolved. Please submit again.",
          });
        }
        return res.status(calendarError.statusCode || 500).json({
          error:
            calendarError.message || "Failed to create Google Calendar event",
        });
      }
    } else if (medium === "Virtual" && req.body.virtualLink) {
      // Custom link: save Interview first, then Schedule
      const interview = new Interview({
        ...req.body,
        interviewType,
        round: suggestedRound,
        interviewRound: interviewRoundLabel,
        externalInterviewers,
        status: status || "Scheduled",
        virtualLink: req.body.virtualLink,
        scheduledDate, // Use the constructed scheduledDate
      });
      await interview.save();

      // Auto-select the applicant
      await autoSelectApplicant(applicantId);

      await handleCustomLink(interview, req);
      return res.status(201).json({ message: "Interview Created", interview });
    } else {
      // Non-virtual: save Interview as usual
      const interview = new Interview({
        ...req.body,
        interviewType,
        round: suggestedRound,
        interviewRound: interviewRoundLabel,
        externalInterviewers,
        status: status || "Scheduled",
        scheduledDate, // Use the constructed scheduledDate
      });
      await interview.save();

      // Auto-select the applicant
      await autoSelectApplicant(applicantId);

      // Send notification if requested
      if (sendNotification) {
        try {
          // Populate using _id for safety and speed
          const populatedInterview = await Interview.findById(interview._id)
            .populate("applicantId", "email fullName resume yearsOfExperience")
            .populate("jobId", "title")
            .populate("interviewerId", "email employeeName")
            .lean();

          await googleCalendarService.sendPhysicalInterviewNotification(
            populatedInterview,
            false,
            true
          );
        } catch (notifError) {
          console.error(
            "Failed to send notification for physical interview:",
            notifError
          );
        }
      }

      return res.status(201).json({ message: "Interview Created", interview });
    }
  } catch (error) {
    console.error("Error creating interview:", error);
    if (error.name === "ValidationError") {
      res.status(400).json({ error: error.message });
    } else if (error.code === 11000) {
      await fixMongooseSequenceCounter();
      res.status(500).json({
        code: "DUPLICATE_INTERVIEW_ID",
        error: "System sequence error resolved. Please submit again.",
      });
    } else {
      res.status(500).json({ error: error.message });
    }
  }
};

// Get All Interviews
const getAllInterviews = async (req, res) => {
  try {
    const interviews = await Interview.find()
      .populate("applicantId jobId interviewerId")
      .populate({
        path: "schedule",
        select: "status meetLink",
      })
      // .populate({
      //   path: "applicantId",
      //   select: "fullName email",
      // })
      .populate({
        path: "jobId",
        select: "title",
      })
      .populate({
        path: "interviewerId",
        select: "employeeName",
      })
      .sort({ createdAt: -1 });
    return res
      .status(200)
      .json({ message: "Interviews Fetched Successfully", interviews });
  } catch (error) {
    return res.status(500).json({ error: error.message });
  }
};

// Get Single Interview by ID
const getInterviewById = async (req, res) => {
  try {
    const interviewId = Number(req.params.id);
    if (isNaN(interviewId)) {
      return res.status(400).json({ error: "Invalid interview ID format" });
    }

    // Select only necessary fields for interview
    const interview = await Interview.findOne({ interviewId })
      .populate([
        {
          path: "applicantId",
          select:
            "fullName email phone address city state postal linkedIn resume coverletter",
        },
        {
          path: "jobId",
          select: "title _id",
        },
        {
          path: "interviewerId",
          select: "employeeName email _id",
        },
      ])
      .populate({
        path: "schedule",
        select: "status meetLink googleEventId",
        populate: {
          path: "scheduleType",
          select: "name",
        },
      });

    if (!interview) {
      return res.status(404).json({ error: "Interview not found" });
    }

    // Get predefined questions if any
    let predefinedQuestions = null;
    try {
      predefinedQuestions = await PredefinedQuestions.findOne({
        interviewId: interview.interviewId,
      })
        .select("title description questions interviewRounds")
        .populate({
          path: "createdBy",
          select: "employeeName email _id",
        });
    } catch (error) {
      console.error("Error fetching predefined questions:", error);
    }

    // Get admin notes if any
    let adminNotes = null;
    try {
      adminNotes = await AdminNotes.findOne({
        interviewId: interview.interviewId,
      })
        .select(
          "summary strengths weaknesses focusAreas overallRating tags comments"
        )
        .populate([
          {
            path: "createdBy",
            select: "employeeName email _id",
          },
          {
            path: "lastModifiedBy",
            select: "employeeName email _id",
          },
        ]);
    } catch (error) {
      console.error("Error fetching admin notes:", error);
    }

    // Combine all data with only necessary fields
    const response = {
      interview: {
        _id: interview._id,
        interviewId: interview.interviewId,
        applicantId: interview.applicantId,
        jobId: interview.jobId,
        interviewRound: interview.interviewRound,
        interviewType: interview.interviewType,
        round: interview.round,
        scheduledDate: interview.scheduledDate,
        medium: interview.medium,
        status: interview.status,
        virtualLink: interview.virtualLink,
        interviewerId: interview.interviewerId,
        externalInterviewers: interview.externalInterviewers,
        schedule: interview.schedule,
        createdAt: interview.createdAt,
        updatedAt: interview.updatedAt,
      },
      predefinedQuestions,
      adminNotes,
    };

    res.json(response);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Update Interview
const updateInterview = async (req, res) => {
  try {
    const {
      sendNotification = false,
      generateLink,
      status,
      interviewerId,
      externalInterviewers,
      virtualLink,
    } = req.body;

    // Input validation
    if (status && !isValidStatus(status)) {
      return res.status(400).json({ error: "Invalid status value" });
    }

    const interviewId = Number(req.params.id);
    if (isNaN(interviewId)) {
      return res.status(400).json({ error: "Invalid interview ID format" });
    }

    // Find and validate interview
    const interview = await Interview.findOne({ interviewId });
    if (!interview) {
      return res.status(404).json({ error: "Interview not found" });
    }

    // Validate interviewer presence if updating interviewer fields
    if (interviewerId === undefined && externalInterviewers === undefined) {
      // no interviewer update in request
    } else if (
      !hasAnyInterviewer(
        interviewerId || interview.interviewerId,
        externalInterviewers || interview.externalInterviewers
      )
    ) {
      return res.status(400).json({
        error: "At least one interviewer (internal or external) is required",
      });
    }

    // Find or initialize schedule
    let schedule = await Schedule.findOne({ interviewId: interview._id });
    const oldStatus = interview.status;
    let newStatus = status || interview.status;
    if (
      !status &&
      req.body.scheduledDate &&
      req.body.scheduledDate !== String(interview.scheduledDate)
    ) {
      newStatus = "Rescheduled";
    }

    // Handle status changes
    try {
      // Handle Pending status
      if (newStatus === "Pending") {
        console.log("Updating interview to Pending status");
        interview.status = newStatus;
        await interview.save();
        return res.json({ message: "Interview updated to Pending status" });
      }

      // Handle Cancelled status
      if (newStatus === "Cancelled") {
        console.log("Handling interview cancellation");
        await handleCalendarEventCancellation(
          interview,
          schedule,
          newStatus,
          sendNotification
        );
        return res.json({ message: "Interview cancelled successfully" });
      }

      // Handle Completed status
      if (newStatus === "Completed") {
        interview.status = newStatus;
        await interview.save();
        return res.json({ message: "Interview marked as completed" });
      }

      // Update interviewer(s) and other fields if provided before any calendar operations
      if (interviewerId !== undefined) {
        interview.interviewerId = interviewerId;
      }
      if (externalInterviewers !== undefined) {
        interview.externalInterviewers = externalInterviewers;
      }
      if (req.body.scheduledDate) {
        interview.scheduledDate = req.body.scheduledDate;
      }
      if (req.body.medium) {
        interview.medium = req.body.medium;
      }
      interview.status = newStatus;
      await interview.save();
      console.log("Interview fields updated in DB before calendar operations");

      // Handle other status changes (Scheduled, Rescheduled, etc.)
      const shouldCreateNewEvent =
        !schedule ||
        !schedule.googleEventId ||
        oldStatus === "Cancelled" ||
        oldStatus === "Pending";

      if (shouldCreateNewEvent) {
        const targetMedium = req.body.medium || interview.medium;
        if (generateLink === true && targetMedium === "Virtual") {
          // Generate new Google Calendar event
          await handleNewCalendarEvent(
            interview,
            schedule,
            req,
            newStatus,
            sendNotification
          );
        } else if (virtualLink) {
          // Handle custom link
          await handleCustomLink(
            interview,
            schedule,
            req,
            newStatus,
            sendNotification,
            virtualLink
          );
        } else {
          // Just update status and specific fields (already saved above, but handle notification)
          console.log("Interview updated locally:", newStatus);

          if (sendNotification) {
            try {
              // Populate using _id for safety and speed
              const populated = await Interview.findById(interview._id)
                .populate(
                  "applicantId",
                  "email fullName resume yearsOfExperience"
                )
                .populate("jobId", "title")
                .populate("interviewerId", "email employeeName")
                .lean();

              await googleCalendarService.sendPhysicalInterviewNotification(
                populated,
                true,
                true
              );
            } catch (err) {
              console.error(
                "Error sending notification for physical update:",
                err
              );
            }
          }
        }
      } else {
        // Update existing event
        await updateExistingEvent(
          interview,
          schedule,
          req,
          newStatus,
          sendNotification
        );
      }

      return res.json({
        message: "Interview updated successfully",
        interviewId: interview.interviewId,
        status: newStatus,
      });
    } catch (error) {
      console.error("Error updating interview:", error);
      return res.status(500).json({
        error:
          "Failed to update interview: " + (error.message || "Unknown error"),
        details: error.stack,
      });
    }
  } catch (error) {
    console.error("Error in updateInterview:", error);
    return res.status(500).json({
      error: "Internal server error: " + error.message,
      details: error.stack,
    });
  }
};

// Helper function to handle new calendar event creation
async function handleNewCalendarEvent(
  interview,
  schedule,
  req,
  newStatus,
  sendNotification
) {
  try {
    console.log("Creating new calendar event for interview:", {
      interviewId: interview._id,
      oldStatus: interview.status,
      newStatus,
    });

    // Populate required fields
    const populatedInterview = await Interview.findById(interview._id)
      .populate(
        "applicantId",
        "email fullName resume coverletter yearsOfExperience"
      )
      .populate("jobId", "title");

    if (!populatedInterview.applicantId || !populatedInterview.jobId) {
      throw new Error("Applicant or Job information is missing");
    }

    // Create calendar event
    const calendarEvent = await handleCalendarEventCreation(
      {
        ...req.body,
        _id: interview._id,
        applicantId: populatedInterview.applicantId._id,
        jobId: populatedInterview.jobId._id,
        interviewerId: interview.interviewerId,
        externalInterviewers: interview.externalInterviewers,
        scheduledDate: req.body.scheduledDate || interview.scheduledDate,
        medium: interview.medium,
        status: newStatus,
        applicantFullName: populatedInterview.applicantId.fullName,
        applicantEmail: populatedInterview.applicantId.email,
        jobTitle: populatedInterview.jobId.title,
        sendNotification: sendNotification, // Explicitly pass the flag
      },
      req,
      sendNotification
    );

    console.log("Calendar event created successfully:", {
      eventId: calendarEvent?.eventId,
      meetLink: calendarEvent?.meetLink,
    });

    // Create or update schedule
    if (!schedule) {
      schedule = new Schedule({
        interviewId: interview._id,
        scheduledBy: req.user._id,
        status: newStatus,
        googleEventId: calendarEvent.eventId,
        meetLink: calendarEvent.meetLink,
        calendarEventData: calendarEvent.eventData,
        reminderSent: sendNotification,
      });
    } else {
      schedule.googleEventId = calendarEvent.eventId;
      schedule.meetLink = calendarEvent.meetLink;
      schedule.calendarEventData = calendarEvent.eventData;
      schedule.reminderSent = sendNotification;
      schedule.status = newStatus;
    }

    await schedule.save();
    console.log("Schedule saved successfully:", schedule._id);

    // Update interview
    interview.virtualLink = calendarEvent.meetLink;
    interview.status = newStatus;
    await interview.save();
    console.log("Interview updated with virtual link and status:", newStatus);
  } catch (error) {
    console.error("Error in calendar event creation:", error);
    throw error;
  }
}

// Helper function to handle custom link updates
async function handleCustomLink(
  interview,
  schedule,
  req,
  newStatus,
  sendNotification,
  virtualLink
) {
  try {
    if (!schedule) {
      schedule = new Schedule({
        interviewId: interview._id,
        scheduledBy: req.user._id,
        status: newStatus,
        meetLink: virtualLink,
        reminderSent: sendNotification,
      });
    } else {
      schedule.meetLink = virtualLink;
      schedule.status = newStatus;
      schedule.reminderSent = sendNotification;
    }

    await schedule.save();
    console.log("Schedule updated with custom link");

    interview.virtualLink = virtualLink;
    interview.status = newStatus;
    await interview.save();
    console.log("Interview updated with custom link and status:", newStatus);
  } catch (error) {
    console.error("Error handling custom link:", error);
    throw error;
  }
}

// Helper function to update existing calendar event
async function updateExistingEvent(
  interview,
  schedule,
  req,
  newStatus,
  sendNotification
) {
  try {
    // First, populate the interview with all required fields
    const populatedInterview = await Interview.findOne({ _id: interview._id })
      .populate({
        path: "applicantId",
        select: "email fullName resume",
        model: Applicant,
      })
      .populate({
        path: "jobId",
        select: "title",
        model: Job,
      })
      .populate({
        path: "interviewerId",
        select: "email employeeName",
        model: Employee,
      })
      .lean();

    if (!populatedInterview) {
      throw new Error("Interview not found");
    }

    // Ensure required fields exist
    if (!populatedInterview.applicantId) {
      throw new Error("Applicant data is missing");
    }
    if (!populatedInterview.jobId) {
      throw new Error("Job data is missing");
    }
    if (!populatedInterview.interviewerId) {
      throw new Error("Interviewer data is missing");
    }

    // Format interviewers as an array if it's a single object
    const interviewers = Array.isArray(populatedInterview.interviewerId)
      ? populatedInterview.interviewerId
      : [populatedInterview.interviewerId];

    // Build the event data object with all required fields
    const eventData = {
      _id: interview._id,
      applicantId: {
        _id: populatedInterview.applicantId._id,
        fullName: populatedInterview.applicantId.fullName || "No Name",
        email: populatedInterview.applicantId.email || "no-email@example.com",
        resume: populatedInterview.applicantId.resume || "",
      },
      applicantFullName: populatedInterview.applicantId.fullName || "No Name",
      applicantEmail:
        populatedInterview.applicantId.email || "no-email@example.com",
      jobId: {
        _id: populatedInterview.jobId._id,
        title: populatedInterview.jobId.title || "No Title",
      },
      jobTitle: populatedInterview.jobId.title || "No Title",
      interviewerId: interviewers.map((i) => ({
        _id: i._id,
        employeeName: i.employeeName || "Interviewer",
        email: i.email || "interviewer@example.com",
      })),
      // calendar label
      interviewRound:
        populatedInterview.interviewRound ||
        req.body.interviewRound ||
        (populatedInterview.interviewType && populatedInterview.round
          ? `${toOrdinal(populatedInterview.round)} round - ${populatedInterview.interviewType}`
          : "Interview"),
      interviewType: populatedInterview.interviewType,
      round: populatedInterview.round,
      scheduledDate: req.body.scheduledDate || interview.scheduledDate,
      medium: populatedInterview.medium || "In-Person",
      status: newStatus,
      virtualLink: populatedInterview.virtualLink || "",
      googleEventId: schedule.googleEventId,
    };

    // Include external attendees
    const externalEmails = Array.isArray(
      populatedInterview.externalInterviewers
    )
      ? populatedInterview.externalInterviewers
      : [];
    eventData.attendeeEmails = [
      ...interviewers.map((i) => i.email).filter(Boolean),
      ...externalEmails,
    ];
    if (externalEmails.length > 0) {
      eventData.externalInterviewers = externalEmails;
    }

    // Update the event in Google Calendar
    const updatedEvent = await googleCalendarService.updateInterviewEvent(
      schedule.googleEventId,
      eventData,
      sendNotification
    );

    // Update schedule
    schedule.status = newStatus;
    schedule.reminderSent = sendNotification;
    if (req.body.scheduledDate) {
      schedule.scheduledDate = req.body.scheduledDate;
    }
    await schedule.save();

    // Update interview
    interview.status = newStatus;
    if (req.body.scheduledDate) {
      interview.scheduledDate = req.body.scheduledDate;
    }
    await interview.save();

    console.log("Existing event updated with status:", newStatus);
    return { success: true, event: updatedEvent };
  } catch (error) {
    console.error("Error updating existing event:", error);
    throw error;
  }
}

// Helper function to handle non-virtual interviews or other updates
async function handleNonVirtualUpdates(interview, interviewerId, req) {
  if (interviewerId) {
    interview.interviewerId = interviewerId;
  }
  Object.assign(interview, req.body);
  await interview.save();
  return interview;
}

// Delete Interview
const deleteInterview = async (req, res) => {
  try {
    const interviewId = Number(req.params.id);
    if (isNaN(interviewId)) {
      return res.status(400).json({ error: "Invalid interview ID format" });
    }

    const { sendNotification = false } = req.body;
    const interview = await Interview.findOne({ interviewId });
    if (!interview) {
      return res.status(404).json({ error: "Interview not found" });
    }

    // If interview is virtual, delete Google Calendar event first
    if (interview.medium === "Virtual") {
      try {
        const schedule = await Schedule.findOne({ interviewId: interview._id });
        if (schedule && schedule.googleEventId) {
          // Populate both interviewer and applicant data to get email addresses
          const populatedInterview = await Interview.findById(interview._id)
            .populate("interviewerId", "email")
            .populate("applicantId", "email")
            .populate("jobId", "title")
            .exec();

          // Attempt to delete Google Calendar event
          const result = await googleCalendarService.cancelInterviewEvent(
            schedule.googleEventId
          );
          if (!result || result.success === false) {
            return res.status(500).json({
              error:
                "Failed to delete Google Calendar event. Interview was NOT deleted.",
            });
          }

          // Send cancellation notifications if enabled
          try {
            await googleCalendarService.sendCancellationNotification(
              populatedInterview,
              sendNotification
            );
          } catch (notifyError) {
            // Log but do not block deletion
            console.error(
              "Error sending cancellation notification:",
              notifyError
            );
          }

          await Schedule.deleteOne({ _id: schedule._id });
        }
      } catch (calendarError) {
        // Calendar failed: do NOT delete from DB
        console.error(
          "Error deleting calendar event, aborting DB delete:",
          calendarError
        );
        return res.status(500).json({
          error:
            "Failed to delete Google Calendar event: " + calendarError.message,
        });
      }
    }

    // Only reach here if calendar was deleted or not needed
    await Interview.deleteOne({ _id: interview._id });
    res.status(200).json({ message: "Interview deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Add new function for manual reminder sending
const sendManualReminder = async (req, res) => {
  try {
    const interviewId = Number(req.params.id);
    if (isNaN(interviewId)) {
      return res.status(400).json({ error: "Invalid interview ID format" });
    }

    const { sendNotification = true } = req.body;

    // Find interview by interviewId
    const interview = await Interview.findOne({ interviewId });
    if (!interview) {
      return res.status(404).json({ error: "Interview not found" });
    }

    // Find the schedule
    const schedule = await Schedule.findOne({
      interviewId: interview._id,
    });
    if (!schedule) {
      return res.status(404).json({ message: "Schedule not found" });
    }

    if (sendNotification) {
      // Populate necessary data
      const populatedInterview = await Interview.findOne({ interviewId })
        .populate("interviewerId", "email employeeName")
        .populate("applicantId", "email fullName")
        .populate("jobId", "title")
        .exec();

      // Send notifications
      await googleCalendarService.sendInterviewNotification(
        populatedInterview,
        schedule.meetLink,
        false,
        true
      );

      // Update reminder status
      schedule.reminderSent = true;
      await schedule.save();

      res.status(200).json({
        message: "Reminder sent successfully",
        schedule,
      });
    } else {
      res.status(400).json({
        message: "Reminder sending was disabled",
      });
    }
  } catch (error) {
    console.error("Error sending manual reminder:", error);
    res.status(500).json({ error: error.message });
  }
};

// Get Interviews by Interviewer ID
const getInterviewsByInterviewer = async (req, res) => {
  try {
    const interviewerId = req.params.interviewerId;

    if (!interviewerId) {
      return res.status(400).json({ error: "Interviewer ID is required" });
    }

    const interviews = await Interview.find({
      interviewerId: { $in: [interviewerId] },
    })
      .populate("applicantId jobId interviewerId")
      .populate({
        path: "schedule",
        select: "status meetLink",
      })
      .populate({
        path: "jobId",
        select: "title",
      })
      .populate({
        path: "interviewerId",
        select: "employeeName",
      })
      .sort({ scheduledDate: -1 });

    // Fetch feedback status for these interviews
    const interviewIds = interviews.map(i => i._id);
    const feedbackController = require("./interviewFeedbackController");
    const InterviewFeedback = require("../../model/Interview/InterviewFeedback"); // Ensure path is correct

    const feedbacks = await InterviewFeedback.find({
      interviewId: { $in: interviewIds },
      interviewerId
    });

    const interviewsWithStatus = interviews.map(interview => {
      const fb = feedbacks.find(f => f.interviewId.toString() === interview._id.toString());
      const isSent = fb?.finalReview?.recommendation ? true : false;
      const inProgress = fb && (fb.candidateAssessment?.length > 0 || fb.technicalSkills?.length > 0);
      
      let feedbackStatus = "pending";
      if (isSent) feedbackStatus = "sent";
      else if (inProgress) feedbackStatus = "progress";

      return {
        ...interview.toObject(),
        feedbackStatus,
        recommendation: fb?.finalReview?.recommendation || null
      };
    });

    return res.status(200).json({
      message: "Interviews fetched successfully",
      interviews: interviewsWithStatus,
    });
  } catch (error) {
    console.error("Error fetching interviews by interviewer:", error);
    return res.status(500).json({
      error: error.message || "Failed to fetch interviews",
    });
  }
};

module.exports = {
  createInterview,
  getAllInterviews,
  getInterviewById,
  updateInterview,
  deleteInterview,
  sendManualReminder,

  updateCompletedInterviews,
  autoSelectApplicant,
  getInterviewsByInterviewer,
};
