const { Employee } = require("../../model/Employee/Employee");
const { ZkUserRecord } = require("../../model/Attendance/zkAttendance");
const { WebClient } = require("@slack/web-api");
const moment = require("moment");
const NepaliDate = require("nepali-date-converter");
const {
  generateImage,
  createMonthlyAttendanceReport,
  getMonthName,
} = require("./zktecoMainController");
const FormData = require("form-data");
const axios = require("axios");
const { SLACK_USER_TOKEN, SLACK_BOT_TOKEN } = require("../../config");
const { formatDateYYYYMMDDDashed } = require("../../Utils/dateUtils");
const shiftModel = require("../../model/Shift/shifts");
const Logger = require("./../../../logger")("notifyEmployee.js");

const slackClient = new WebClient(process.env.SLACK_BOT_TOKEN);

const lookupUserByEmail = async (email) => {
  try {
    const response = await slackClient.users.lookupByEmail({
      email,
    });

    return response.user.id;
  } catch (error) {
    Logger.printInfo(`Error looking up user by email: ${error.message}`);
    return null;
  }
};

//notify employee by choice
const notifyByChoice = async (req, res) => {
  const { message, email } = req.body;
  const { buffer, originalname } = req.file || {}; // Get the file buffer and original name, if available

  try {
    const imageBuffer = await generateImage(email);
    const slackUserId = await lookupUserByEmail(email);

    // Send message with or without attachment based on file availability
    if (buffer && originalname) {
      const formData = new FormData();
      formData.append("channel", slackUserId);
      formData.append("initial_comment", message);
      formData.append("file", buffer, { filename: originalname });

      const uploadResponse = await axios.post(
        "https://slack.com/api/files.upload",
        formData,
        {
          headers: {
            Authorization: `Bearer ${SLACK_USER_TOKEN}`, // Slack user token
            ...formData.getHeaders(),
          },
        }
      );

      if (uploadResponse.data.ok) {
        const fileId = uploadResponse.data.file.id;

        const publicURLResponse = await axios.post(
          "https://slack.com/api/files.sharedPublicURL",
          { file: fileId },
          {
            headers: {
              Authorization: `Bearer ${SLACK_USER_TOKEN}`, // Slack user token
            },
          }
        );

        if (publicURLResponse.data.ok) {
          const publicUrl = publicURLResponse.data.file.permalink_public;
          const msg = await slackClient.chat.postMessage({
            channel: slackUserId,
            text: `${message}`,
            attachments: [
              {
                fallback: "Image Attachment",
                image_url: publicUrl,
              },
            ],
          });
          return res.status(200).json({ message: "File sent successfully" });
        } else {
          Logger.printError(new Error(publicURLResponse.data.error), {
            method: "SLACK_UPLOAD",
            originalUrl: req.originalUrl,
            user: req.user || {},
            error: publicURLResponse.data.error,
          });
          return res
            .status(500)
            .json({ error: "Error uploading file to Slack" });
        }
      }
    } else {
      // Send message without attachment
      const msg = await slackClient.chat.postMessage({
        channel: slackUserId,
        text: `${message}`,
      });
      return res.status(200).json({ message: "Message sent successfully" });
    }
  } catch (error) {
    Logger.printError(
      new Error(`Error sending file to Slack: ${error.message}`),
      {
        method: "SEND_FILE",
        originalUrl: req.originalUrl,
        user: req.user || {},
        error: { message: error.message },
      }
    );
    return res.status(500).json({ error: "Error sending file to Slack" });
  }
};

//notify employee with monthly attendance report
const notifyAttendanceReport = async () => {
  const startTime = Date.now();
  let employees = [];
  let successCount = 0;
  let errorCount = 0;
  
  const nepaliDate = new NepaliDate();
  const nepaliMonthNumber = nepaliDate.getMonth() + 1; 
  const nepaliMonthName = getMonthName(nepaliMonthNumber);

  try {
    employees = await Employee.find({ status: "working" }).lean().exec();

    if (!employees.length) {
      Logger.printInfo("No employees found for notification");
      return;
    }

    for (const employee of employees) {
      const { email, employeeName } = employee;

      try {
        // Lookup Slack user
        const user = await slackClient.users.lookupByEmail({ email });
        if (!user?.user?.id) {
          errorCount++;
          continue;
        }

        // Open conversation
        const conversation = await slackClient.conversations.open({
          users: user.user.id,
          return_im: true,
        });

        if (!conversation?.channel?.id) {
          throw new Error("Invalid conversation response");
        }

        // Generate and send report
        const reportBuffer = await createMonthlyAttendanceReport(email);
        if (!reportBuffer) {
          throw new Error("Failed to generate report");
        }

        await slackClient.files.uploadV2({
          file: reportBuffer,
          filename: `Monthly_Attendance_Report_${nepaliMonthName}.pdf`,
          title: `Monthly Attendance Report - ${employeeName}`,
          channel_id: conversation.channel.id,
          initial_comment: `Hello ${employeeName}, here's your Monthly Attendance Report for ${nepaliMonthName}.`,
        });

        successCount++;
        Logger.printInfo(`Successfully sent monthly report to ${employeeName} (${email})`);
      } catch (error) {
        errorCount++;
        Logger.printError(
          new Error(`Error processing employee: ${error.message}`),
          {
            method: "PROCESS_EMPLOYEE",
            originalUrl: "cron/notifyAttendanceReport",
            user: { email: employee?.email || "unknown" },
            error: { message: error.message },
          }
        );

        // Small delay between processing employees
        await new Promise((resolve) => setTimeout(resolve, 500));
      }
    }
  } catch (error) {
    Logger.printError(
      new Error(`Error notifying attendance report: ${error.message}`),
      {
        method: "NOTIFY_REPORT_CRITICAL",
        originalUrl: "cron/notifyAttendanceReport",
        error: { message: error.message },
      }
    );
    throw error;
  } finally {
    const duration = Math.round((Date.now() - startTime) / 1000);
    Logger.printInfo(
      JSON.stringify({
        event: "NOTIFICATION_SUMMARY",
        total: employees.length,
        success: successCount,
        failed: errorCount,
        duration: `${duration}s`,
        timestamp: new Date().toISOString(),
      })
    );
  }
};

//notify employee in morning
const notifyEmployeesMorning = async () => {
  try {
    const today = formatDateYYYYMMDDDashed(new Date());
    const employees = await Employee.find({ status: "working" }).exec();
    await Promise.all(
      employees.map(async (employee) => {
        const { employeeNumber, email, employeeName } = employee;
        const slackUserId = await lookupUserByEmail(email);
        const shift = await shiftModel.findOne({
          "assignedTo.userSn": employeeNumber,
        });

        if (slackUserId && shift) {
          const pipeline = [
            {
              $match: {
                userSn: employeeNumber,
              },
            },
            {
              $project: {
                attendanceByDate: {
                  $filter: {
                    input: "$attendanceByDate",
                    as: "record",
                    cond: {
                      $and: [
                        { $eq: ["$$record.date", today] },
                        {
                          $in: [
                            "$$record.status",
                            ["present", "WFH", "absent"],
                          ],
                        },
                      ],
                    },
                  },
                },
              },
            },
            { $unwind: "$attendanceByDate" },
          ];
          const [todaysAttendance] =
            await ZkUserRecord.aggregate(pipeline).exec();

          if (todaysAttendance && todaysAttendance.attendanceByDate) {
            const { entryTime, status, date } =
              todaysAttendance.attendanceByDate;
            let message = "";

            if (status === "absent") {
              message = `Hello ${employeeName}, Your punch IN is missing for ${date}. Please update it`;
            } else {
              const lateByMs = Math.max(
                moment(entryTime, "HH:mm").diff(
                  moment(shift.startTime, "HH:mm")
                ),
                0
              );

              const lateByMinutes = Math.round(lateByMs / (1000 * 60));

              if (lateByMinutes > 60) {
                var combineLateTime = `${Math.floor(lateByMinutes / 60)} hr ${lateByMinutes % 60
                  } Minute`;
              } else {
                combineLateTime = `${lateByMinutes} Minute`;
              }

              if (lateByMinutes > 5) {
                message = ` Hello ${employeeName}, you're late by ${combineLateTime}. Please be on Time. Thank you.`;
              } else {
                message = ` Hello ${employeeName}, you arrived timely. Thank you.`;
              }
            }

            if (message !== "") {
              try {
                const response = await slackClient.chat.postMessage({
                  channel: slackUserId,
                  text: message,
                });

                Logger.printInfo(
                  `Message sent to ${employeeName}: ${response.ts}`
                );
              } catch (error) {
                Logger.printError(
                  new Error(`Failed to send message to ${employeeName}`),
                  {
                    method: "SEND_MESSAGE",
                    originalUrl: "cron/notifyEmployeesMorning",
                    user: { email: employee?.email || "unknown" },
                    error: { message: error.message },
                  }
                );
              }
            }
          } else {
            Logger.printInfo(`No attendance data found for ${employeeName}`);
          }
        } else {
          Logger.printInfo(`No Slack user found for ${employeeName}`);
        }
      })
    );
  } catch (error) {
    Logger.printError(
      new Error(`Error notifying employees in the morning: ${error.message}`),
      {
        method: "NOTIFY_EMPLOYEES_MORNING",
        originalUrl: "cron/notifyEmployeesMorning",
        error: { message: error.message },
      }
    );
  }
};
const notifyEmployeeAbsent = async () => {
  try {
    const today = formatDateYYYYMMDDDashed(new Date());
    const employees = await Employee.find({ status: "working" }).exec();
    await Promise.all(
      employees.map(async (employee) => {
        const { employeeNumber, email, employeeName } = employee;
        const slackUserId = await lookupUserByEmail(email);
        const shift = await shiftModel.findOne({
          "assignedTo.userSn": employeeNumber,
        });

        if (slackUserId && shift) {
          const pipeline = [
            {
              $match: {
                userSn: employeeNumber,
              },
            },
            {
              $project: {
                attendanceByDate: {
                  $filter: {
                    input: "$attendanceByDate",
                    as: "record",
                    cond: {
                      $and: [
                        { $eq: ["$$record.date", today] },
                        {
                          $in: [
                            "$$record.status",
                            ["present", "WFH", "absent"],
                          ],
                        },
                      ],
                    },
                  },
                },
              },
            },
            { $unwind: "$attendanceByDate" },
          ];
          const [todaysAttendance] =
            await ZkUserRecord.aggregate(pipeline).exec();

          if (todaysAttendance && todaysAttendance.attendanceByDate) {
            const { entryTime, status, date } =
              todaysAttendance.attendanceByDate;
            let message = "";

            if (status === "absent") {
              message = `Hello ${employeeName}, You are absent today i.e. ${date}.`;
            }

            if (message !== "") {
              try {
                const response = await slackClient.chat.postMessage({
                  channel: slackUserId,
                  text: message,
                });

                Logger.printInfo(
                  `Message sent to ${employeeName}: ${response.ts}`
                );
              } catch (error) {
                Logger.printError(
                  new Error(`Failed to send message to ${employeeName}`),
                  {
                    method: "SEND_MESSAGE",
                    originalUrl: "cron/notifyEmployeesMorning",
                    user: { email: employee?.email || "unknown" },
                    error: { message: error.message },
                  }
                );
              }
            }
          } else {
            Logger.printInfo(`No attendance data found for ${employeeName}`);
          }
        } else {
          Logger.printInfo(`No Slack user found for ${employeeName}`);
        }
      })
    );
  } catch (error) {
    Logger.printInfo(
      `Error notifying employees in the morning: ${error.message}`
    );
  }
};
//notify employee with their entry and exit time and workhour
const notifyEmployeewithTime = async () => {
  try {
    const today = new Date();
    today.setDate(today.getDate() - 1);
    const yesterday = formatDateYYYYMMDDDashed(today);

    const employees = await Employee.find({ status: "working" }).exec();

    await Promise.all(
      employees.map(async (employee) => {
        const { employeeNumber, email, employeeName } = employee;
        const slackUserId = await lookupUserByEmail(email);
        const shift = await shiftModel.findOne({
          "assignedTo.userSn": employeeNumber,
        });

        if (slackUserId && shift) {
          const pipeline = [
            {
              $match: {
                userSn: employeeNumber,
              },
            },
            {
              $project: {
                attendanceByDate: {
                  $filter: {
                    input: "$attendanceByDate",
                    as: "record",
                    cond: {
                      $and: [
                        { $eq: ["$$record.date", yesterday] },
                        { $in: ["$$record.status", ["present", "WFH"]] },
                      ],
                    },
                  },
                },
              },
            },
            { $unwind: "$attendanceByDate" },
          ];
          const [todaysAttendance] =
            await ZkUserRecord.aggregate(pipeline).exec();

          if (todaysAttendance && todaysAttendance.attendanceByDate) {
            const { entryTime, exitTime, date, workHour } =
              todaysAttendance.attendanceByDate;
            const lateByMs = Math.max(
              moment(entryTime, "HH:mm").diff(moment(shift.startTime, "HH:mm")),
              0
            );

            const lateByMinutes = Math.round(lateByMs / (1000 * 60));

            if (lateByMinutes > 60) {
              var combineLateTime = `${Math.floor(lateByMinutes / 60)} hr ${lateByMinutes % 60
                } Minute`;
            } else {
              combineLateTime = `${lateByMinutes} Minute`;
            }

            let moringingentrymessage = "";
            if (lateByMinutes > 5) {
              moringingentrymessage = `You were late by ${combineLateTime}. Please be on Time.`;
            } else {
              moringingentrymessage = `You arrived timely. Thank you.`;
            }
            const workhour = parseFloat(workHour).toFixed(1);
            const message = `Your  attendance for ${date} is Entry Time:${entryTime}, Exit Time:${exitTime} , Work Hours: ${workhour}. ${moringingentrymessage}`;

            if (message !== "") {
              try {
                const response = await slackClient.chat.postMessage({
                  channel: slackUserId,
                  text: message,
                });

                Logger.printInfo(
                  `Message sent to ${employeeName}: ${response.ts}`
                );
              } catch (error) {
                Logger.printError(error, req);
              }
            }
          } else {
            Logger.printInfo(`No attendance data found for ${employeeName}`);
          }
        }
      })
    );
  } catch (err) {
    Logger.printInfo(`Error notifying employees with time: ${err.message}`);
  }
};

//notify teammate if employee is on leave
const notifyLeaveOnSlack = async () => {
  try {
    // Fetch all employees
    const employees = await Employee.find();

    // Iterate through each employee
    for (const employee of employees) {
      const { employeeName, projectTeam, leave } = employee;
      const today = new NepaliDate().format("YYYY/MM/DD");

      // Check if the employee has leave today
      const hasLeaveToday = (leave || []).some((leaveItem) => {
        return (leaveItem?.leaveTakenOn || []).some((takenOn) => takenOn.from === today);
      });

      if (hasLeaveToday) {
        // Get team members of the employee
        const teamMembers = employees.filter(
          (emp) => emp.projectTeam === projectTeam || emp.projectTeam == "HR"
        );
        // Notify team members about the employee on leave
        for (const teamMember of teamMembers) {
          const slackUserId = await lookupUserByEmail(teamMember.email);
          const message = `${employeeName} is on leave today.`;

          //Send message to team member on Slack
          await slackClient.chat.postMessage({
            channel: slackUserId,
            text: message,
          });

          console.log(`Message sent to ${teamMember.employeeName} on Slack.`);
        }
      }
    }
    Logger.printInfo("Leave notifications sent successfully");
  } catch (error) {
    Logger.printInfo(`Error notifying employees on leave: ${error.message}`);
  }
};

//notify in slack general message about employee birthday
const notifyBirthdayOnSlack = async () => {
  try {
    // Fetch all employees
    const employees = await Employee.find();

    // Get current month and day
    const nepaliDate = new NepaliDate(new Date());
    const currentMonth = (nepaliDate.getMonth() + 1)
      .toString()
      .padStart(2, "0");
    const currentDay = nepaliDate.getDate().toString().padStart(2, "0");
    const today = `${currentMonth}/${currentDay}`;

    // Iterate through each employee
    for (const birthdayEmployee of employees) {
      const { employeeName, dob, email } = birthdayEmployee;

      // Extract month and day from date of birth
      const [birthYear, birthMonth, birthDay] = dob.split("/");
      if (
        birthMonth &&
        birthDay &&
        birthMonth === currentMonth &&
        birthDay === currentDay
      ) {
        // Send birthday message to the "#general" channel
        const generalChannel = "#general";
        const generalMessage = `Today is ${employeeName}'s birthday! 🎉 Let's wish ${employeeName} a very happy birthday! 🎂`;

        // Send birthday message to the "#general" channel on Slack
        await slackClient.chat.postMessage({
          channel: generalChannel,
          text: generalMessage,
        });

        Logger.printInfo(`Birthday message sent to ${generalChannel}`);

        // Send birthday message to the birthday employee
        const slackUserId = await lookupUserByEmail(email);
        const birthdayMessage = `Happy birthday, ${employeeName}! 🎉🎂`;

        // Send birthday message to the birthday employee on Slack
        await slackClient.chat.postMessage({
          channel: slackUserId,
          text: birthdayMessage,
        });

        Logger.printInfo(`Birthday message sent to ${employeeName}`);
      }
    }
  } catch (error) {
    Logger.printInfo(`Error notifying employees on birthday: ${error.message}`);
  }
};

module.exports = {
  notifyEmployeesMorning,
  notifyEmployeewithTime,
  notifyByChoice,
  notifyAttendanceReport,
  notifyLeaveOnSlack,
  notifyBirthdayOnSlack,
  notifyEmployeeAbsent,
};
