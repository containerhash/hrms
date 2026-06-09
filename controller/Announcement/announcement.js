const { Employee } = require("../../model/Employee/Employee");
const { Announcement } = require("../../model/Announcement/Announcement");
const userModel = require("../../model/Users/userModals");

//post announcements
const Logger = require("./../../../logger")("announcementcontroller.js");
const { uploadFile, deleteFile } = require("../../Utils/s3");
const { sendEmail } = require("../../Utils/notify");
const moment = require("moment");
const { changeToEnglishDate } = require("../../Utils/dateUtils");

const postAnnouncement = async (req, res) => {
  try {
    const {
      topic,
      details,
      type, // 'notice' | 'invitation'
      eventDate,
      recipients = [], // optional email list
      scheduleSendAt, // optional date for scheduling
    } = req.body;

    // Basic validation
    if (!topic || !details || !type || !eventDate) {
      return res
        .status(400)
        .json({ success: false, message: "Missing required fields" });
    }

    // Handle optional image upload (multer memory storage expected as req.file)
    let imageUrl, imageFileName, imageExpiresAt;
    if (req.file) {
      const allowedExt = ["png", "jpeg", "jpg"];
      const maxSize = 5 * 1024 * 1024; // 5MB
      const ext = (req.file.originalname.split(".").pop() || "").toLowerCase();
      if (!allowedExt.includes(ext) || req.file.size > maxSize) {
        return res.status(406).json({
          success: false,
          error: "Invalid File or File size exceeds beyond 5MB.",
        });
      }
      // Upload to S3
      imageUrl = await uploadFile(req.file);
      imageFileName = req.file.originalname; // key used by uploadFile
      // Convert Nepali date to English date and set expiry 30 days after eventDate
      const englishDate = changeToEnglishDate(eventDate);
      imageExpiresAt = moment(englishDate).add(30, "days").toDate();
    }

    const announcement = await Announcement.create({
      topic,
      details,
      type: String(type).toLowerCase(),
      eventDate: new Date(eventDate),
      imageUrl,
      imageFileName,
      imageExpiresAt,
      recipients,
      scheduleSendAt: scheduleSendAt ? new Date(scheduleSendAt) : undefined,
    });

    // Send immediately if:
    // - type is notice (no RSVP) OR
    // - type is invitation and no future scheduleSendAt
    const shouldSendNow =
      !scheduleSendAt || new Date(scheduleSendAt).getTime() <= Date.now();

    if (shouldSendNow) {
      await sendAnnouncementEmails(announcement);
      announcement.sentAt = new Date();
      await announcement.save();
    }

    res.status(200).json({ announcement, success: true });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something went wrong", e });
  }
};

// get all announcements
const getAnnouncement = async (req, res) => {
  const { id } = req.params;
  try {
    let query = {};
    const currentEmployee = await Employee.findOne({ employeeNumber: id });
    const userRole = await userModel.findOne(
      { email: currentEmployee.email },
      { role: 1 }
    );
    if (userRole.role === "USER") {
      query["project.name"] = currentEmployee.project.name;
    }

    const leaveMessages = []; // Array to store leave messages

    const announcements = await Announcement.find()
      .populate({
        path: 'attendees',
        select: 'employeeName employeeNumber',
      })
      .populate({
        path: 'declined',
        select: 'employeeName employeeNumber',
      })
      .sort({ createdAt: -1 });

    res.status(200).json({ leaveMessages, announcements });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something went wrong", e });
  }
};

// get a specific announcement
const getSingleAnnouncement = async (req, res) => {
  try {
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement) return res.status(404).send("Announcement not found.");
    res.status(200).json({ announcement });
  } catch (e) {
    res.status(400).json({ message: "Something went wrong", e });
  }
};

// Get announcements with eventDate >= start of today (upcoming, including today and future)
const getUpcomingAnnouncements = async (req, res) => {
  try {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );
    const announcements = await Announcement.find({
      eventDate: { $gte: startOfToday },
    }).sort({ eventDate: 1 });
    res.status(200).json({ announcements });
  } catch (e) {
    res.status(400).json({ message: "Something went wrong", e });
  }
};

// Get announcements with eventDate < now (past)
const getPastAnnouncements = async (req, res) => {
  try {
    const now = new Date();
    const announcements = await Announcement.find({
      eventDate: { $lt: now },
    }).sort({ eventDate: -1 });
    res.status(200).json({ announcements });
  } catch (e) {
    res.status(400).json({ message: "Something went wrong", e });
  }
};

// Update an announcement
const updateAnnouncement = async (req, res) => {
  try {
    const announcement = await Announcement.findById(req.params.id);
    if (!announcement) return res.status(404).send("Announcement not found.");

    const { topic, details, type, eventDate, recipients, scheduleSendAt } =
      req.body;

    if (topic !== undefined) announcement.topic = topic;
    if (details !== undefined) announcement.details = details;
    if (type !== undefined) announcement.type = String(type).toLowerCase();
    if (eventDate !== undefined) {
      announcement.eventDate = new Date(eventDate);
      // recalc image expiry
      if (announcement.imageUrl) {
        announcement.imageExpiresAt = moment(announcement.eventDate)
          .add(30, "days")
          .toDate();
      }
    }
    if (Array.isArray(recipients)) announcement.recipients = recipients;
    if (scheduleSendAt !== undefined)
      announcement.scheduleSendAt = scheduleSendAt
        ? new Date(scheduleSendAt)
        : undefined;

    // optional new image replace
    if (req.file) {
      // delete old if exists
      if (announcement.imageFileName) {
        try {
          await deleteFile(announcement.imageFileName);
        } catch (err) {
          Logger.printError(err, req);
        }
      }
      const allowedExt = ["png", "jpeg", "jpg"];
      const maxSize = 5 * 1024 * 1024;
      const ext = (req.file.originalname.split(".").pop() || "").toLowerCase();
      if (!allowedExt.includes(ext) || req.file.size > maxSize) {
        return res.status(406).json({
          success: false,
          error: "Invalid File or File size exceeds beyond 5MB.",
        });
      }
      const newUrl = await uploadFile(req.file);
      announcement.imageUrl = newUrl;
      announcement.imageFileName = req.file.originalname;
      announcement.imageExpiresAt = moment(announcement.eventDate)
        .add(30, "days")
        .toDate();
    }

    await announcement.save();
    res.status(200).json({ announcement });
  } catch (e) {
    res.status(400).json({ message: "Something went wrong", e });
  }
};

// Delete an announcement
const deleteAnnouncement = async (req, res) => {
  try {
    const announcement = await Announcement.findByIdAndRemove(req.params.id);
    if (!announcement) return res.status(404).send("Announcement not found.");
    // cleanup S3 image
    if (announcement.imageFileName) {
      try {
        await deleteFile(announcement.imageFileName);
      } catch (err) {
        Logger.printError(err, req);
      }
    }

    res.status(200).json({ announcement });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something went wrong", e });
  }
};

// RSVP: mark joining or not
const rsvpAnnouncement = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, empId } = req.body; // status: 'join' | 'decline'
    if (
      !status ||
      !["join", "decline"].includes(String(status).toLowerCase())
    ) {
      return res
        .status(400)
        .json({ success: false, message: "Invalid status" });
    }

    const announcement = await Announcement.findById(id);
    if (!announcement) return res.status(404).send("Announcement not found.");

    // identify employee by token or body
    let employee = null;
    const fallbackEmpId = empId;
    try {
      if (req.user?.email) {
        employee = await Employee.findOne({ email: req.user.email });
      }
    } catch (err) {}
    if (!employee && fallbackEmpId) {
      employee = await Employee.findById(fallbackEmpId);
    }
    if (!employee) {
      return res
        .status(400)
        .json({ success: false, message: "Employee not found" });
    }

    const empObjectId = employee._id;
    const update = {};
    if (String(status).toLowerCase() === "join") {
      update.$addToSet = { attendees: empObjectId };
      update.$pull = { declined: empObjectId };
    } else {
      update.$addToSet = { declined: empObjectId };
      update.$pull = { attendees: empObjectId };
    }

    const updated = await Announcement.findByIdAndUpdate(id, update, {
      new: true,
    });
    return res.status(200).json({ success: true, announcement: updated });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something went wrong", e });
  }
};

// Helper: send emails (notice or invitation)
const sendAnnouncementEmails = async (announcement) => {
  try {
   
    const receivers = ["announcement@eeposit.com"]; // to all at once (DL)
     const cc = ["hr@virtuosway.com"]; // add CC

    const isInvitation =
      String(announcement.type).toLowerCase() === "invitation";
    const subjectPrefix = isInvitation ? "Invitation" : "Notice";
    const subject = `[${subjectPrefix}] ${announcement.topic}`;

    const html = isInvitation
      ? buildInvitationEmailHtml(announcement)
      : buildNoticeEmailHtml(announcement);

    // notify.sendEmail(subject, body(html), receivers[], html=true, is_daemon=false, bcc=[], cc=[])
    await sendEmail(subject, html, receivers, true, false, [], cc);
  } catch (err) {
    // Log only; don't throw to avoid crashing schedulers
    Logger.printError(err);
  }
};

// Email template: Notice
const buildNoticeEmailHtml = (announcement) => {
  const dateStr = new Date(announcement.eventDate).toLocaleString();
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <style>
        body { font-family: Arial, sans-serif; color:#333; }
        .container { max-width: 720px; margin:0 auto; padding:24px; background:#f9f9f9; border-radius:8px; }
        .header { text-align:center; margin-bottom:16px; }
        .logo { max-width: 160px; }
        .title { margin:0; font-size:20px; }
        .meta { color:#666; font-size:13px; margin:8px 0 16px; }
        .content { line-height:1.6; white-space:pre-wrap; }
        .img { margin-top:16px; }
        .footer { margin-top:24px; font-size:12px; color:#777; text-align:center; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <img class="logo" src="https://virtuosway.com/static/media/Vlogo.32c7745febace4c77327.png" alt="Virtuosway" />
          <h2 class="title">Company Notice</h2>
        </div>
        <div class="meta">Event Date: ${dateStr}</div>
        <div class="content">${announcement.details}</div>
        ${announcement.imageUrl ? `<div class="img"><img src="${announcement.imageUrl}" alt="Notice Image" style="max-width:100%; border-radius:4px;"/></div>` : ""}
        <div class="footer">This is an automated message. Please do not reply.</div>
      </div>
    </body>
    </html>
  `;
};

// Email template: Invitation (e.g., dinner/outing)
const buildInvitationEmailHtml = (announcement) => {
  const dateStr = new Date(announcement.eventDate).toLocaleString();
  return `
    <!DOCTYPE html>
    <html>
    <head>
      <meta charset="UTF-8" />
      <style>
        body { font-family: Arial, sans-serif; color:#333; }
        .container { max-width: 720px; margin:0 auto; padding:24px; background:#fff7f0; border-radius:8px; border:1px solid #f1d5bd; }
        .header { text-align:center; margin-bottom:16px; }
        .logo { max-width: 160px; }
        .title { margin:0; font-size:22px; color:#b35b00; }
        .meta { color:#444; font-size:14px; margin:8px 0 16px; }
        .content { line-height:1.7; white-space:pre-wrap; }
        .cta { margin-top:16px; padding:12px 16px; background:#ff8c1a; color:#fff; border-radius:6px; display:inline-block; text-decoration:none; }
        .footer { margin-top:24px; font-size:12px; color:#777; text-align:center; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <img class="logo" src="https://virtuosway.com/static/media/Vlogo.32c7745febace4c77327.png" alt="Virtuosway" />
          <h2 class="title">You're Invited!</h2>
        </div>
        <div class="meta"><strong>When:</strong> ${dateStr}</div>
        <div class="content">
          ${announcement.details}
          <br/><br/>
          We look forward to your presence. Please RSVP in the HRMS portal.
        </div>
        ${announcement.imageUrl ? `<div style="margin-top:16px;"><img src="${announcement.imageUrl}" alt="Invitation Image" style="max-width:100%; border-radius:4px;"/></div>` : ""}
        <div class="footer">This is an automated invitation from HRD.</div>
      </div>
    </body>
    </html>
  `;
};

// Scheduled job: send pending scheduled invitations/notices
const processScheduledAnnouncements = async () => {
  try {
    const now = new Date();
    const pending = await Announcement.find({
      sentAt: { $exists: false },
      scheduleSendAt: { $lte: now },
    });
    for (const ann of pending) {
      await sendAnnouncementEmails(ann);
      ann.sentAt = new Date();
      await ann.save();
    }
    return { success: true, processed: pending.length };
  } catch (err) {
    Logger.printError(err);
    return { success: false, error: err?.message };
  }
};

// Scheduled job: delete expired images (30 days after event date)
const cleanupExpiredAnnouncementImages = async () => {
  try {
    const now = new Date();
    const list = await Announcement.find({
      imageFileName: { $exists: true, $ne: null },
      imageExpiresAt: { $lte: now },
    });
    let removed = 0;
    for (const ann of list) {
      try {
        await deleteFile(ann.imageFileName);
        ann.imageUrl = undefined;
        ann.imageFileName = undefined;
        ann.imageExpiresAt = undefined;
        await ann.save();
        removed++;
      } catch (err) {
        Logger.printError(err);
      }
    }
    return { success: true, removed };
  } catch (err) {
    Logger.printError(err);
    return { success: false, error: err?.message };
  }
};

module.exports = {
  postAnnouncement,
  getAnnouncement,
  getSingleAnnouncement,
  updateAnnouncement,
  deleteAnnouncement,
  rsvpAnnouncement,
  processScheduledAnnouncements,
  cleanupExpiredAnnouncementImages,
  getUpcomingAnnouncements,
  getPastAnnouncements,
};
