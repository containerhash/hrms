const NepaliDate = require("nepali-date-converter");

const getSaturdaysAndSundays = (year, month) => {
  const date = new NepaliDate(year, month, 1);

  let numSaturdays = 0;
  let numSundays = 0;

  while (date.getMonth() === month) {
    const dayOfWeek = date.getDay();
    if (dayOfWeek === 0) {
      numSundays++;
    } else if (dayOfWeek === 6) {
      numSaturdays++;
    }
    date.setDate(date.getDate() + 1);
  }

  return numSaturdays + numSundays;
};

const getPayRollDate = () => {
  const date = new NepaliDate(new Date());
  const year = date.getYear();
  const month = date.getMonth() + 1;
  const lastDayOfMonth = new Date(year, month, 0).getDate();
  return lastDayOfMonth;
};

// Helper function to get the number of days in a month
function getDaysInMonth(year, month) {
  const nepaliMonths = [
    31, // Baisakh
    31, // Jestha
    31, // Ashad
    32, // Shrawan
    31, // Bhadra
    31, // Ashwin
    30, // Kartik
    29, // Mangsir
    30, // Poush
    29, // Magh
    30, // Falgun
    30, // Chaitra
  ];

  // Adjust the last day of Falgun for leap years
  if (month === 10 && isLeapYear(year)) {
    return 31;
  }

  return nepaliMonths[month - 1];
}

function isLeapYear(year) {
  // Check if the year is divisible by 4 and not divisible by 100, or it is divisible by 400
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
}

module.exports = { getSaturdaysAndSundays, getPayRollDate, getDaysInMonth };
