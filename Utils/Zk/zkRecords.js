const Logger = require("./../../../logger")("zkRecords.js ");
const getZkRecords = async (zkInstance) => {
  try {
    await zkInstance.createSocket();
  } catch (e) {
    Logger.printInfo(`Error in creating socket: ${e}`);
  }
  const { data } = await zkInstance.getAttendances();

  await zkInstance.disconnect();

  return data;
};

module.exports = { getZkRecords };
