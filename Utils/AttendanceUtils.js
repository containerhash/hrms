const NepaliDate = require("nepali-date-converter");
const { ZkUserRecord } = require("../model/Attendance/zkAttendance");

const getAbsentUser = async () => {
  const userAttendance = await ZkUserRecord.find({});
  const nepaliDate = new NepaliDate(new Date());
  const todaysDate = nepaliDate.format("YYYY/MM/DD");

  userAttendance.forEach(async (user) => {
    const { attendanceByDate } = user;
    const currentDateObj = attendanceByDate.find(
      (obj) => obj.date === todaysDate
    );

    if (!currentDateObj) {
      const newAttendanceObj = {
        status: "absent",
        wfh: false,
        isOnLeave: false,
        date: todaysDate,
        entryTime: "-",
        exitTime: "-",
        workHour: "0.00",
        morningStatus: "",
        eveningStatus: "",
        absent: true,
        holiday: false,
        weekend: false,
        leave: false,
      };

      // Push the newAttendanceObj to the attendanceByDate array
      attendanceByDate.push(newAttendanceObj);
    }

    // Save the updated user record
    await user.save();
  });
};

module.exports = { getAbsentUser };
