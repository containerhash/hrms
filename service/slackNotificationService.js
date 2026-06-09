const { sendSlackNotification } = require("../Utils/notify");

const sendLeaveRequestInfo = async (leaveRequestInfo) => {
  try {
    const message = `${leaveRequestInfo.requestedBy} has requested a leave.For more info : Please visit in hrms.virtuosway.com`;
    await sendSlackNotification(message, false, [leaveRequestInfo.requestedTo]);
  } catch (error) {
    console.log(error);
    throw error;
  }
};
module.exports = {
  sendLeaveRequestInfo,
};
