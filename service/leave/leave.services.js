const NepaliDate = require("nepali-date-converter");
const calculateProportionateLeave = (dateOfJoining, totalLeavePerYear) => {
  const joinDate = new Date(dateOfJoining);
  const nepaliDate = new NepaliDate();
  const currentDate = new Date(nepaliDate.format("YYYY-MM-DD"));
  const daysInService = Math.ceil(
    (currentDate - joinDate) / (1000 * 60 * 60 * 24)
  );
  const proportionateLeave = (daysInService / 365) * totalLeavePerYear;
  const originalNumber = proportionateLeave;
  if (originalNumber - Math.floor(originalNumber) >= 0.5) {
    return Math.ceil(originalNumber);
  } else {
    return Math.floor(originalNumber);
  }
};

module.exports = calculateProportionateLeave;
