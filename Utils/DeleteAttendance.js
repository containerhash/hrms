const deleteAttendance = async (userAttendance, todaysDate) => {
  userAttendance.forEach(async (user) => {
    const { attendanceByDate } = user;

    // Check if the attendanceByDate array exists and if an object for the currentDate already exists
    const currentDateObjIndex = attendanceByDate.findIndex(
      (obj) => obj.date === todaysDate
    );

    if (currentDateObjIndex !== -1) {
      // Remove the currentDateObj from the attendanceByDate array
      attendanceByDate.splice(currentDateObjIndex, 1);
    }

    // Save the updated user record
    await user.save();
  });
};
