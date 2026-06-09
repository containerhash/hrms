const applicantModel = require("../../model/Jobs/Applicant");
const Interview = require("../../model/Interview/Interview");
const feedbackModel = require("../../model/Interview/Feedback");
const { Onboarding } = require("../../model/Jobs/Onboarding");
const {
  ApplicationHistory,
  historyAction,
} = require("../../model/Jobs/ApplicationHistory");
const { sendError, sendSuccess } = require("../../Utils/response.utils");
const mongoose = require("mongoose");

/**
 * Get comprehensive timeline for an applicant
 * Includes application status changes, interviews, onboarding, and other events
 */
const getApplicantTimeline = async (req, res) => {
  console.log("Starting getApplicantTimeline for ID:", req.params.id);
  console.log("Request params:", req.params);
  console.log("Request query:", req.query);

  try {
    const { id } = req.params;

    if (!id) {
      return sendError(res, "Applicant ID is required", 400);
    }

    // Validate if the ID is a valid ObjectId
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return sendError(res, "Invalid applicant ID format", 400);
    }

    // Get the applicant
    const applicant = await applicantModel.findById(id).lean();

    if (!applicant) {
      return sendError(res, "Applicant not found", 404);
    }

    // Find all related applicants
    const relatedApplicants = await applicantModel.find({
      $or: [{ email: applicant.email }, { phone: applicant.phone }],
    }).lean();

    const applicantIds = relatedApplicants.filter(a => a && a._id).map(a => a._id);
    
    // Fetch job titles for all related applicants
    const jobModel = require("../../model/Jobs/Job");
    const applicantsWithJobTitles = await Promise.all(relatedApplicants.filter(a => a && a._id).map(async (a) => {
      const job = await jobModel.findById(a.jobId).lean();
      return {
        ...a,
        jobTitle: job ? job.title : (a.position || "Unknown Position")
      };
    }));

    const applicantsMap = applicantsWithJobTitles.reduce((acc, a) => {
      acc[a._id.toString()] = a;
      return acc;
    }, {});

    // Ensure the primary applicant is also in the map with its latest job title
    const primaryJob = await jobModel.findById(applicant.jobId).lean();
    applicantsMap[id] = {
      ...applicant,
      jobTitle: primaryJob ? primaryJob.title : (applicant.position || "Current Position")
    };

    // 1. Get application history for all related applicants
    let applicationHistory = [];
    try {
      applicationHistory = await ApplicationHistory.find({ 
        applicantId: { $in: applicantIds },
        isArchived: { $ne: true }
      })
        .sort({ createdAt: 1 })
        .populate("changedBy", "userName email role")
        .lean();
    } catch (historyError) {
      console.error("Error fetching application history:", historyError);
    }

    // 2. Get interview details for all related applicants
    let interviews = [];
    try {
      interviews = await Interview.find({ 
        applicantId: { $in: applicantIds },
        isArchived: { $ne: true }
      })
        .populate("jobId", "title")
        .populate("interviewerId", "employeeName email")
        .sort({ scheduledDate: 1 })
        .lean();
    } catch (interviewError) {
      console.error("Error fetching interviews:", interviewError);
    }

    // 3. Get onboarding details
    let onboarding = null;
    try {
      onboarding = await Onboarding.findOne({
        $or: [
          { applicantId: { $in: applicantIds } },
          { employeeId: { $in: applicantIds.map(id => id.toString()) } },
        ],
        isArchived: { $ne: true },
      })
        .populate("designation", "title level")
        .populate("department", "departmentName")
        .populate("project", "name code")
        .populate("reportingManager", "employeeName email")
        .lean();
    } catch (onboardingError) {
      console.error("Error fetching onboarding details:", onboardingError);
    }

    // 4. Get feedback for interviews
    let feedbacks = [];
    if (interviews.length > 0) {
      try {
        const interviewIds = interviews.map((i) => i._id);
        feedbacks = await feedbackModel
          .find({
            scheduleId: { $in: interviewIds },
          })
          .lean();
      } catch (feedbackError) {
        console.error("Error fetching feedback:", feedbackError);
      }
    }

    // 5. Combine all events into a single timeline
    const timeline = [];
    const addedIds = new Set();

    // Check if we have an explicit creation event for the current job
    const hasCurrentCreation = applicationHistory.some(h => 
      h.applicantId.toString() === id && 
      (h.subType === "CREATED" || h.action === "CREATED") &&
      (!h.jobId || h.jobId.toString() === applicant.jobId?.toString())
    );

    if (!hasCurrentCreation) {
      timeline.push({
        id: `current_app_init`,
        type: "APPLICATION",
        subType: "CREATED",
        date: applicant.createdAt || new Date(),
        title: "Application Received",
        description: "Candidate applied for the position",
        icon: "file-text",
        isRelated: false,
        jobId: applicant.jobId,
        jobTitle: applicantsMap[id]?.jobTitle,
        journeyId: "current",
        status: "completed"
      });
      addedIds.add("current_app_init");
    }

    // Add application events from history
    applicationHistory.forEach((event) => {
      if (!event || !event._id) return;
      
      const eventApplicant = applicantsMap[event.applicantId.toString()];
      const eventJobId = event.jobId?._id?.toString() || event.jobId?.toString();
      const applicantJobId = applicant.jobId?._id?.toString() || applicant.jobId?.toString();

      const isCurrentJob = event.applicantId.toString() === id && 
                          (!eventJobId || eventJobId === applicantJobId);

      timeline.push({
        id: event._id,
        type: "APPLICATION",
        subType: event.action || "UNKNOWN_ACTION",
        date: event.createdAt || new Date(),
        title: getEventTitle("APPLICATION", event.action, event) || "Application Event",
        description: `${getEventDescription("APPLICATION", event.action, event) || ""} ${!isCurrentJob ? `(Job: ${eventApplicant?.jobTitle || "Other"})` : ""}`,
        icon: getEventIcon("APPLICATION", event.action) || "file-text",
        isRelated: !isCurrentJob,
        jobId: eventApplicant?.jobId,
        jobTitle: eventApplicant?.jobTitle,
        journeyId: isCurrentJob ? "current" : `related_${event.applicantId}`,
        data: {
          ...event,
          changedBy: event.changedBy
            ? {
                id: event.changedBy._id || null,
                name: event.changedBy.employeeName || event.changedBy.username || "Unknown User",
                email: event.changedBy.email || null,
              }
            : null,
        },
        status: event.action === "rejection_email_sent" ? "rejected" : "completed"
      });
      addedIds.add(event._id.toString());
    });

    // Add interview events
    interviews.forEach((interview) => {
      if (!interview || !interview._id) return;

      const eventApplicant = applicantsMap[interview.applicantId.toString()];
      const interviewJobId = interview.jobId?._id?.toString() || interview.jobId?.toString();
      const applicantJobId = applicant.jobId?._id?.toString() || applicant.jobId?.toString();

      const isCurrentJob = interview.applicantId.toString() === id && 
                          (interviewJobId === applicantJobId);

      const feedback = feedbacks.find(
        (f) =>
          f &&
          f.scheduleId &&
          (f.scheduleId.equals
            ? f.scheduleId.equals(interview._id)
            : f.scheduleId.toString() === interview._id.toString())
      );

      timeline.push({
        id: interview._id,
        type: "INTERVIEW",
        subType: interview.status || "SCHEDULED",
        date: interview.scheduledDate || interview.createdAt || new Date(),
        title: `Interview ${interview.status ? interview.status.toLowerCase() : "scheduled"}`,
        description: `Interview for ${interview.jobId?.title || eventApplicant?.jobTitle || "position"} ${!isCurrentJob ? "(Other Application)" : ""}`,
        icon: getEventIcon("INTERVIEW", interview.status || "SCHEDULED") || "calendar",
        isRelated: !isCurrentJob,
        jobId: interview.jobId?._id || interview.jobId,
        jobTitle: interview.jobId?.title || eventApplicant?.jobTitle,
        status: interview.status,
        journeyId: isCurrentJob ? "current" : `related_${interview.applicantId}`,
        data: {
          ...interview,
          feedback: feedback || null,
          jobTitle: interview.jobId?.title || eventApplicant?.jobTitle,
          interviewer: interview.interviewerId
            ? {
                id: interview.interviewerId._id || null,
                name: interview.interviewerId.employeeName || "Unknown Interviewer",
                email: interview.interviewerId.email || null,
              }
            : null,
        },
      });
      addedIds.add(interview._id.toString());
    });

    // Add onboarding events
    if (onboarding && onboarding._id) {
      const onboardingJobId = onboarding.jobId?._id?.toString() || onboarding.jobId?.toString();
      const applicantJobId = applicant.jobId?._id?.toString() || applicant.jobId?.toString();

      const isCurrentJob = onboarding.applicantId && onboarding.applicantId.toString() === id &&
                          (onboardingJobId === applicantJobId);
      
      timeline.push({
        id: onboarding._id,
        type: "ONBOARDING",
        subType: onboarding.status || "PENDING",
        date: onboarding.actualJoiningDate || onboarding.expectedJoiningDate || onboarding.createdAt || new Date(),
        title: `Onboarding ${onboarding.status ? onboarding.status.toLowerCase() : "started"}`,
        description: `Onboarding for ${onboarding.designation?.title || "new position"} ${!isCurrentJob ? "(Other Application)" : ""}`,
        icon: getEventIcon("ONBOARDING", onboarding.status || "PENDING") || "user-plus",
        isRelated: !isCurrentJob,
        jobId: onboarding.applicantId && applicantsMap[onboarding.applicantId.toString()]?.jobId,
        journeyId: isCurrentJob ? "current" : `related_${onboarding.applicantId}`,
        data: {
          ...onboarding,
          designation: onboarding.designation || null,
          department: onboarding.department || null,
          project: onboarding.project || null,
          reportingManager: onboarding.reportingManager
            ? {
                id: onboarding.reportingManager._id || null,
                name: onboarding.reportingManager.employeeName || "Unknown Manager",
                email: onboarding.reportingManager.email || null,
              }
            : null,
        },
      });
      addedIds.add(onboarding._id.toString());
    }

    // 6a. Synthesize status change events for related applicants with terminal statuses
    // This ensures the timeline shows rejection/selection status even when ApplicationHistory doesn't have explicit entries
    relatedApplicants.forEach((relApplicant) => {
      if (!relApplicant || !relApplicant._id) return;
      if (relApplicant._id.toString() === id) return; // Skip the current applicant

      const terminalStatuses = ["rejected", "selected", "confirmed", "hired", "did_not_join"];
      if (!terminalStatuses.includes(relApplicant.status)) return;

      const relApplicantId = relApplicant._id.toString();
      const journeyId = `related_${relApplicantId}`;

      // Check if we already have a status change event for this related applicant in this journey
      const hasStatusEvent = timeline.some(
        (t) => t.journeyId === journeyId && 
               (t.subType === "STATUS_CHANGED" || t.status === relApplicant.status)
      );

      if (!hasStatusEvent) {
        const eventApplicant = applicantsMap[relApplicantId];
        const statusEventId = `related_status_${relApplicantId}`;
        if (!addedIds.has(statusEventId)) {
          timeline.push({
            id: statusEventId,
            type: "APPLICATION",
            subType: "STATUS_CHANGED",
            date: relApplicant.updatedAt || relApplicant.createdAt || new Date(),
            title: `Application ${relApplicant.status}`,
            description: `Application for ${eventApplicant?.jobTitle || "position"} was ${relApplicant.status}`,
            icon: relApplicant.status === "rejected" ? "x-circle" : "check-circle",
            isRelated: true,
            jobId: relApplicant.jobId,
            jobTitle: eventApplicant?.jobTitle,
            status: relApplicant.status,
            journeyId: journeyId,
            data: { status: relApplicant.status },
          });
          addedIds.add(statusEventId);
        }
      }

      // Also synthesize an application creation event if missing for this related applicant
      const hasAppEvent = timeline.some(
        (t) => t.journeyId === journeyId && t.subType === "CREATED"
      );
      if (!hasAppEvent) {
        const eventApplicant = applicantsMap[relApplicantId];
        const appEventId = `related_app_${relApplicantId}`;
        if (!addedIds.has(appEventId)) {
          timeline.push({
            id: appEventId,
            type: "APPLICATION",
            subType: "CREATED",
            date: relApplicant.createdAt || new Date(),
            title: "Application Received",
            description: `Applied for ${eventApplicant?.jobTitle || "position"} (Other Application)`,
            icon: "file-text",
            isRelated: true,
            jobId: relApplicant.jobId,
            jobTitle: eventApplicant?.jobTitle,
            status: "completed",
            journeyId: journeyId,
          });
          addedIds.add(appEventId);
        }
      }
    });

    // 6. Process archived history from previousApplications
    if (applicant.previousApplications && applicant.previousApplications.length > 0) {
      applicant.previousApplications.forEach((app, index) => {
        const appId = `archived_${index}`;
        const isRelated = true;

        // Add application event for this archived application
        const appEventId = `${appId}_app`;
        if (!addedIds.has(appEventId)) {
          timeline.push({
            id: appEventId,
            type: "APPLICATION",
            subType: "CREATED",
            date: app.appliedDate || new Date(),
            title: "Application Submitted",
            description: `Applied for ${app.jobTitle || "Archived Position"} (Archived)`,
            icon: "file-text",
            isRelated: isRelated,
            jobId: app.jobId,
            jobTitle: app.jobTitle,
            status: "completed",
            journeyId: appId,
            data: { jobId: app.jobId, jobTitle: app.jobTitle, status: app.status }
          });
          addedIds.add(appEventId);
        }

        // Add status change event if it was resolved
        if (app.resolvedDate && app.status !== "pending") {
          const resId = `${appId}_resolved`;
          if (!addedIds.has(resId)) {
            timeline.push({
              id: resId,
              type: "APPLICATION",
              subType: "STATUS_CHANGED",
              date: app.resolvedDate,
              title: `Application ${app.status}`,
              description: `Application process was finalized as ${app.status}`,
              icon: app.status === "rejected" ? "x-circle" : "check-circle",
              isRelated: isRelated,
              jobId: app.jobId,
              jobTitle: app.jobTitle,
              status: app.status,
              journeyId: appId,
              data: { status: app.status }
            });
            addedIds.add(resId);
          }
        }

        // Add interview events for this archived application
        if (app.interviews && app.interviews.length > 0) {
          app.interviews.forEach((iv, iIndex) => {
            const ivId = iv._id?.toString() || `${appId}_iv_${iIndex}`;
            if (addedIds.has(ivId)) return;

            timeline.push({
              id: ivId,
              type: "INTERVIEW",
              subType: iv.status || "COMPLETED",
              date: iv.scheduledDate || new Date(),
              title: `Interview ${iv.status ? iv.status.toLowerCase() : "completed"}`,
              description: `${iv.interviewType || "Interview"} for ${app.jobTitle} (Archived)`,
              icon: "calendar",
              isRelated: isRelated,
              jobId: app.jobId,
              jobTitle: app.jobTitle,
              status: iv.status || "Completed",
              journeyId: appId,
              data: { ...iv, feedback: iv.feedback }
            });
            addedIds.add(ivId);
          });
        }

        // Add onboarding event if present
        if (app.onboarding) {
          const onbId = app.onboarding._id?.toString() || `${appId}_onb`;
          if (!addedIds.has(onbId)) {
            timeline.push({
              id: onbId,
              type: "ONBOARDING",
              subType: app.onboarding.status || "COMPLETED",
              date: app.onboarding.actualJoiningDate || app.onboarding.createdAt || new Date(),
              title: "Onboarding",
              description: `Onboarding for ${app.jobTitle} (Archived)`,
              icon: "user-check",
              isRelated: isRelated,
              jobId: app.jobId,
              jobTitle: app.jobTitle,
              journeyId: appId,
              data: app.onboarding
            });
            addedIds.add(onbId);
          }
        }
      });
    }

    // Sort timeline by date
    timeline.sort((a, b) => new Date(a.date) - new Date(b.date));

    // Generate summary
    const summary = {
      totalEvents: timeline.length,
      byType: timeline.reduce((acc, event) => {
        acc[event.type] = (acc[event.type] || 0) + 1;
        return acc;
      }, {}),
      byStatus: {
        application: applicant.status || "APPLIED",
        interview: interviews.filter(i => i.applicantId.toString() === id).length > 0
          ? interviews.filter(i => i.applicantId.toString() === id).pop().status
          : "NOT_SCHEDULED",
        onboarding: onboarding ? onboarding.status : "NOT_STARTED",
      },
    };

    return res.status(200).json({
      success: true,
      message: "Applicant timeline retrieved successfully",
      data: {
        timeline,
        summary,
        applicant: {
          id: applicant._id,
          name: applicant.fullName || (applicant.firstName + " " + applicant.lastName) || "Unknown",
          email: applicant.email,
          status: applicant.status,
          yearsOfExperience: applicant.yearsOfExperience,
        },
      },
    });
  } catch (error) {
    console.error("Error in getApplicantTimeline:", {
      message: error.message,
      stack: error.stack,
      request: {
        params: req.params,
        query: req.query,
        method: req.method,
        url: req.originalUrl,
      },
    });
    return sendError(
      res,
      "An error occurred while fetching applicant timeline",
      500
    );
  }
};

// Helper functions
function getEventTitle(type, action, data = {}) {
  const normalizedAction = action?.toLowerCase();
  const titles = {
    APPLICATION: {
      CREATED: "Application Submitted",
      STATUS_CHANGED: `Status changed to ${data.newStatus || ""}`,
      UPDATED: "Application Updated",
      applicant_updated: "Application Merged to New Job",
      DELETED: "Application Deleted",
      REJECTION_EMAIL_SENT: "Rejection Email Sent",
    },
    INTERVIEW: {
      SCHEDULED: "Interview Scheduled",
      RESCHEDULED: "Interview Rescheduled",
      COMPLETED: "Interview Completed",
      CANCELLED: "Interview Cancelled",
    },
    ONBOARDING: {
      STARTED: "Onboarding Started",
      IN_PROGRESS: "Onboarding In Progress",
      COMPLETED: "Onboarding Completed",
      CANCELLED: "Onboarding Cancelled",
    },
  };

  return titles[type]?.[normalizedAction] || titles[type]?.[action] || `${type} ${action}`;
}

function getEventDescription(type, action, data = {}) {
  const normalizedAction = action?.toLowerCase();
  const descriptions = {
    APPLICATION: {
      CREATED: "Application was submitted",
      STATUS_CHANGED: `Status changed from ${data.oldStatus || "N/A"} to ${data.newStatus || "N/A"}`,
      UPDATED: "Application details were updated",
      applicant_updated: "Applied to a new job - previous application details preserved in history",
      DELETED: "Application was deleted",
      REJECTION_EMAIL_SENT: `Rejection email was sent to ${data.metadata?.recipient || "applicant"}`,
    },
    INTERVIEW: {
      SCHEDULED: "Interview has been scheduled",
      RESCHEDULED: "Interview has been rescheduled",
      COMPLETED: "Interview has been completed",
      CANCELLED: "Interview has been cancelled",
    },
  };

  return descriptions[type]?.[normalizedAction] || descriptions[type]?.[action] || "";
}

function getEventIcon(type, status) {
  const normalizedStatus = status?.toLowerCase();
  const icons = {
    APPLICATION: {
      REJECTION_EMAIL_SENT: "mail",
      applicant_updated: "refresh-cw",
      default: "file-text",
    },
    INTERVIEW: {
      SCHEDULED: "calendar",
      COMPLETED: "check-circle",
      CANCELLED: "x-circle",
      default: "calendar",
    },
    ONBOARDING: {
      COMPLETED: "user-check",
      IN_PROGRESS: "user-plus",
      CANCELLED: "user-x",
      default: "user",
    },
    default: "circle",
  };

  if (type === "INTERVIEW" || type === "ONBOARDING") {
    return icons[type]?.[normalizedStatus] || icons[type]?.[status] || icons[type]?.default || icons.default;
  }
  return icons[type]?.[normalizedStatus] || icons[type]?.[status] || icons[type] || icons.default;
}

module.exports = {
  getApplicantTimeline,
};
