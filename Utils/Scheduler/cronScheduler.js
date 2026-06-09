const {
  notifyAttendanceReport,
  notifyBirthdayOnSlack,
  notifyEmployeesMorning,
  notifyEmployeewithTime,
  notifyLeaveOnSlack,
  notifyEmployeeAbsent,
} = require("../../controller/Attendance/notifyEmployee");
const cron = require("node-cron");
const { getDaysInMonth } = require("../DateServices");
const {
  sortAttendanceDate,
} = require("../../../migration/sort_attendance_date");
const {
  update_zk_log_for_today,
} = require("../../../migration/update_zk_log_for_today");
const {
  update_attendance_for_today,
} = require("../../../migration/update_attendance_for_today");

const {
  update_weekend_for_today,
} = require("../../../migration/update_weekend_for_today");

const {
  update_holiday_for_today,
} = require("../../../migration/update_holiday_for_today");
const {
  update_leave_for_today,
} = require("../../../migration/update_leave_for_today");

const {
  updateAbsentForToday,
} = require("../../../migration/update_absent_for_today");
const { update_zk_logs } = require("../../../migration/update_zk_log");
const { update_attendance } = require("../../../migration/update_attendance");
const {
  updateWFHPendingStatusForToday,
} = require("../../../migration/updateWFHPendingStatus");

const Logger = require("../../../logger")("CronScheduler.js");
const NepaliDate = require("nepali-date-converter");
const { getLastDateOfMonth } = require("../dateUtils");
const { migrateLeaveTypes } = require("../../../migration/leaveaccumulator");
const {
  markOutstationAttendance,
} = require("../../controller/Outstation/outstationAttendanceCron");
const {
  syncGoogleCalendarEvents,
} = require("../../google-services/calendarSyncCron");

const {
  processScheduledAnnouncements,
  cleanupExpiredAnnouncementImages,
} = require("../../controller/Announcement/announcement");
const { processDateBasedAssignments } = require("../wfhScheduler");
const path = require("path");
const { execFile } = require("child_process");
const cronScheduler = () => {
  // Process WFH date-based assignments - run daily at 1:00 AM
  cron.schedule("0 1 * * *", async () => {
    try {
      Logger.printInfo("Running WFH date-based assignment processor");
      await processDateBasedAssignments();
      Logger.printInfo("Completed WFH date-based assignment processing");
    } catch (error) {
      Logger.printError("Error in WFH date-based assignment processor:", error);
    }
  });

  // Outstation attendance auto-marking
  cron.schedule(
    "0 9 * * *",
    async () => {
      Logger.printInfo("[Outstation] Auto-marking attendance at 9:00 AM");
      await markOutstationAttendance("in");
    },
    { scheduled: true, timezone: "Asia/Kathmandu" }
  );
  cron.schedule(
    "0 18 * * *",
    async () => {
      Logger.printInfo("[Outstation] Auto-marking attendance at 6:00 PM");
      await markOutstationAttendance("out");
    },
    { scheduled: true, timezone: "Asia/Kathmandu" }
  );
  const update_at_morning = async () => {
    try {
      Logger.printInfo(
        "----------------------------Check the Absent Users  at morning 10:15 AM---------------------"
      );
      await updateAbsentForToday();

      // Update weekend status for all employees
      const { update_weekend_for_today } = require('../../../migration/update_weekend_for_today');
      await update_weekend_for_today();
      Logger.printInfo("Updated weekend status for all employees");

    } catch (err) {
      console.error("Error in update_at_morning:", err);
      Logger.printError(`Error in update_at_morning: ${err.message}`);
    }
  };
  cron.schedule(
    "15 06 * * *",
    async () => {
      Logger.printInfo(
        "-----------------------------Yesterday Notification at 6:15 A.M.-------------------------"
      );
      await notifyEmployeewithTime();
      Logger.printInfo(
        "----------------------------Check the Weekend FOr Users  at morning 6:15 AM---------------------"
      );
      await sortAttendanceDate();
    },
    {
      scheduled: true,
      timezone: "Asia/Kathmandu",
    }
  );

  cron.schedule(
    "00 10 * * *",
    async () => {
      Logger.printInfo(
        "------------------10:00 Attendance Update-----------------------------"
      );
      await update_zk_logs();
      await update_attendance();
    },
    {
      scheduled: true,
      timezone: "Asia/Kathmandu",
    }
  );

  //update attendance the morning at 10:15 am
  cron.schedule(
    "15 10 * * *",
    async () => {
      await update_at_morning();
    },
    {
      scheduled: true,
      timezone: "Asia/Kathmandu",
    }
  );

  // check if absent ones are present after 10:15
  cron.schedule(
    "00 11 * * *",
    async () => {
      Logger.printInfo(
        "------------------11:00 Attendance Update-----------------------------"
      );
      await update_zk_logs();
      await update_attendance();
    },
    {
      scheduled: true,
      timezone: "Asia/Kathmandu",
    }
  );

  //notification  IN the morning at 10:30 am
  cron.schedule(
    "30 10 * * *",
    async () => {
      await notifyEmployeesMorning();
    },
    {
      scheduled: true,
      timezone: "Asia/Kathmandu",
    }
  );
  cron.schedule(
    "00 18 * * *",
    async () => {
      await update_zk_logs();
      await update_attendance();
      await notifyEmployeeAbsent();
    },
    {
      scheduled: true,
      timezone: "Asia/Kathmandu",
    }
  );

  // Process scheduled announcements daily at 6:00 AM
  cron.schedule(
    "0 6 * * *",
    async () => {
      try {
        const res = await processScheduledAnnouncements();
        if (res?.processed) {
          Logger.printInfo(
            `Processed ${res.processed} scheduled announcements`
          );
        }
      } catch (e) {
        Logger.printError("Error processing scheduled announcements", e);
      }
    },
    { scheduled: true, timezone: "Asia/Kathmandu" }
  );

  // Cleanup expired announcement images daily at 6:00 AM
  cron.schedule(
    "0 6 * * *",
    async () => {
      try {
        const res = await cleanupExpiredAnnouncementImages();
        if (res?.removed) {
          Logger.printInfo(
            `Removed ${res.removed} expired announcement images`
          );
        }
      } catch (e) {
        Logger.printError("Error cleaning up announcement images", e);
      }
    },
    { scheduled: true, timezone: "Asia/Kathmandu" }
  );
  cron.schedule(
    "30 22 * * *",
    async () => {
      Logger.printInfo(
        "--------Updateing Attendance at 10:30 PM ---------------------------------"
      );
      try {
        await update_zk_logs();
        await update_attendance();
        await sortAttendanceDate();
        await updateWFHPendingStatusForToday();
      } catch (e) {
        Logger.printInfo(`Error in ZkAttendanceUserRecord: ${e}`);
      }
    },
    {
      scheduled: true,
      timezone: "Asia/Kathmandu",
    }
  );

  // Run leave accumulation migration on Baisakh 1 at 5 AM
  cron.schedule(
    "0 5 * * *", // Run at 5 AM every day
    async () => {
      try {
        const nepaliDate = new NepaliDate();
        const month = nepaliDate.getMonth();
        const day = nepaliDate.getDate();

        // Check if it's Baisakh 1 (month 0, day 1 in Nepali calendar)
        if (month === 0 && day === 1) {
          Logger.printInfo(
            "Running leave accumulation migration for Baisakh 1 at 5 AM..."
          );
          await migrateLeaveTypes();
        }
      } catch (error) {
        Logger.printError("Error running leave accumulation migration:", error);
      }
    },
    {
      scheduled: true,
      timezone: "Asia/Kathmandu",
    }
  );

  // Sync with Google Calendar every 3 hours
  cron.schedule(
    "0 */3 * * *",
    async () => {
      try {
        Logger.printInfo("Running Google Calendar sync job...");
        const result = await syncGoogleCalendarEvents();
        if (result.success) {
          Logger.printInfo(
            `Successfully synced ${result.count || 0} interviews from Google Calendar`
          );
        } else {
          Logger.printError("Error syncing with Google Calendar:", result.error);
        }
      } catch (error) {
        Logger.printError("Error in Google Calendar sync job:", error);
      }
    },
    {
      scheduled: true,
      timezone: "Asia/Kathmandu",
    }
  );
};

cron.schedule(
  "15 7 * * *",
  () => {
    Logger.printInfo("Notified With Leave");
    notifyLeaveOnSlack();
  },
  {
    scheduled: true,
    timezone: "Asia/Kathmandu",
  }
);

// cron.schedule(
//   "0 0 * * *",
//   () => {
//     notifyBirthdayOnSlack();
//   },
//   {
//     scheduled: true,
//     timezone: "Asia/Kathmandu",
//   }
// );

cron.schedule(
  "00 23 * * *",
  () => {
    const currentDate = new NepaliDate();
    const currentYear = currentDate.getYear();
    const currentMonth = currentDate.getMonth() + 1;
    const daysInMonth = getLastDateOfMonth(currentYear, currentMonth)
      .trim()
      .split("/")
      .pop();

    if (parseInt(currentDate.getDate()) === parseInt(daysInMonth)) {
      notifyAttendanceReport();
    }
  },
  {
    scheduled: true,
    timezone: "Asia/Kathmandu",
  }
);

// Weekly offboarding cleanup - run every Sunday at 1:30 AM
cron.schedule(
  "30 1 * * 0",
  async () => {
    try {
      const scriptPath = path.join(
        __dirname,
        "../../../scripts/offboardEmployee.js"
      );
      Logger.printInfo(
        `[Offboarding] Running weekly cleanup via ${scriptPath}`
      );
      execFile(
        process.execPath,
        [scriptPath],
        { env: process.env },
        (error, stdout, stderr) => {
          if (stdout)
            Logger.printInfo(`[Offboarding] stdout: ${stdout.trim()}`);
          if (stderr)
            Logger.printError(`[Offboarding] stderr: ${stderr.trim()}`);
          if (error) {
            Logger.printError("[Offboarding] Weekly cleanup failed", error);
          } else {
            Logger.printInfo(
              "[Offboarding] Weekly cleanup completed successfully"
            );
          }
        }
      );
    } catch (error) {
      Logger.printError("[Offboarding] Error scheduling weekly cleanup", error);
    }
  },
  { scheduled: true, timezone: "Asia/Kathmandu" }
);

module.exports = { cronScheduler };
