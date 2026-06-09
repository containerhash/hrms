const NepaliDate = require("nepali-date-converter");

const getCurrentDateLogs = (logs, date) => {
  const currentDate = date || new NepaliDate(new Date()).format("YYYY/MM/DD");
  // const currentDate = "2079/12/24";
  const currentDateLogs = logs.filter((record) => {
    const recordDateBS = new NepaliDate(new Date(record.recordTime)).format(
      "YYYY/MM/DD"
    );
    if (recordDateBS === currentDate) {
      return record;
    }
  });
  return currentDateLogs;
};

const formatLogsByDate = async (logs) => {
  const currentDateLogs = getCurrentDateLogs(logs);
  const results = currentDateLogs.reduce((acc, record) => {
    const nepaliDate = new NepaliDate(new Date(record.recordTime));
    const formattedDate = nepaliDate.format("YYYY/MM/DD");
    const userSn = record.deviceUserId;
    if (!acc[userSn]) {
      acc[userSn] = {};
    }
    if (!acc[userSn][formattedDate]) {
      acc[userSn][formattedDate] = [];
    }
    acc[userSn][formattedDate].push(record);
    return acc;
  }, {});
  return results;
};

module.exports = { formatLogsByDate, getCurrentDateLogs };
