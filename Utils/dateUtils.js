const moment = require("moment");

const NepaliDate = require("nepali-date-converter");
const thisyear = new NepaliDate().getYear();

// Get current BS year
const getCurrentBSYear = () => {
  return new NepaliDate().getYear();
};

// const todaydateinDD = new NepaliDate().getDay();
const Nepalimonths = [
  "Baisakh",
  "Jestha",
  "Asar",
  "Shrawan",
  "Bhadra",
  "Aswin",
  "Kartik",
  "Mangsir",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
];

const thismonth = Nepalimonths[new NepaliDate().getMonth()];
const prevmonth = Nepalimonths[new NepaliDate().getMonth() - 1];
const thisMonthNumber = new NepaliDate().getMonth() + 1;
const formattedNepaliDate = (date, format) => {
  return new NepaliDate(date).format(format || "YYYY/MM/DD");
};

const today = new Date();
const yesterday = new Date(today);
yesterday.setDate(today.getDate() - 1);
yesterday.setHours(0, 0, 0, 0);

const calculateRemainingMonthsInYear = (effectivedateStr) => {
  const nepaliDate = new NepaliDate(effectivedateStr);
  const effectiveMonth = nepaliDate.getMonth(); // 0-indexed (0 for Baisakh)
  let remainingMonthsInYear = 12 - effectiveMonth;
  return remainingMonthsInYear;
};

const calculatePropertionateLeave = (months, leaveunit) => {
  const proportionateLeave = (leaveunit / 12) * months;
  return proportionateLeave.toFixed(2); // Returns as a string with 2 decimal places
};

const changeToNepaliDate = (englishDate) => {
  const date = new Date(englishDate);
  const nepaliDate = new NepaliDate(date);
  const formattedDate = nepaliDate.format("YYYY-MM-DD");
  return formattedDate;
};

const ensureEnglishDate = (dateInput) => {
  if (!dateInput) return dateInput;
  let dateStr = "";
  if (typeof dateInput === "string") {
    dateStr = dateInput.split("T")[0].replace(/-/g, "/"); // "2082/12/01"
  } else if (dateInput instanceof Date) {
    if (dateInput.getFullYear() > 2033) {
      dateStr = dateInput.toISOString().split("T")[0].replace(/-/g, "/");
    } else {
      return dateInput;
    }
  }

  const yearMatch = dateStr.match(/^(\d{4})/);
  if (yearMatch && parseInt(yearMatch[1], 10) > 2033) {
    try {
      const nd = new NepaliDate(dateStr);
      const ad = nd.getAD();
      return new Date(Date.UTC(ad.year, ad.month - 1, ad.date));
    } catch (err) {
      console.error("Error converting BS to AD in ensureEnglishDate", err);
    }
  }

  return new Date(dateInput);
};

const getYearFromEnglishUTC = (englishDate) => {
  const date = new Date(englishDate);
  const nepaliDate = new NepaliDate(date);
  const formattedDate = nepaliDate.getYear();
  return formattedDate;
};

const changeToEnglishDate = (nepaliDate) => {
  const date = new NepaliDate(nepaliDate);
  const englishDate = date.toJsDate();
  return englishDate;
};

const formatDateYYYYMMDD = (date) => {
  return moment(date).format("YYYY-MM-DD");
};
const formatDateYYYYMMDDDashed = (date) => {
  return moment(date).format("YYYY/MM/DD");
};

const changeToNepalidateUTC = (englishDate) => {
  // const date = new Date(englishDate);
  const nepaliDate = new NepaliDate(formatDateYYYYMMDD(englishDate));
  const formattedDate = nepaliDate.format("YYYY-MM-DD");
  // console.log(nepaliDate);

  const momentdate = moment(formattedDate).format();
  return momentdate;
};
const previousNepaliYear = new NepaliDate().getYear() - 1;

function calculateYesterdayWorkHours(attendanceRecords) {
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);

  return attendanceRecords.reduce((acc, record) => {
    const recordDate = new Date(record.date);
    const workHour = parseFloat(record.workHour);

    if (isNaN(workHour)) {
      return acc;
    }

    if (recordDate.toDateString() === yesterday.toDateString()) {
      acc += workHour;
    }

    return acc;
  }, 0);
}
function getWeekStartEnd() {
  const today = new Date();
  const day = today.getDay();

  const weekStart = new Date(today);
  weekStart.setDate(today.getDate() - day);

  const weekEnd = new Date(today);
  weekEnd.setDate(today.getDate() - day + 6);

  return {
    start: weekStart,
    end: weekEnd,
  };
}
function calculateWorkHoursInRange(attendanceRecords, startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);

  return attendanceRecords
    .reduce((acc, record) => {
      const recordDate = new Date(record.date);
      const workHour = parseFloat(record.workHour);

      if (isNaN(workHour)) {
        return acc;
      }

      if (recordDate >= start && recordDate <= end) {
        acc += workHour;
      }

      return acc;
    }, 0)
    .toFixed(2);
}

const nepaliMonthDays = {
  2079: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], // 2079
  2080: [31, 32, 31, 32, 31, 30, 30, 30, 29, 29, 30, 30], // 2080
  2081: [31, 32, 31, 32, 31, 30, 30, 30, 29, 30, 29, 31], // 2081
  2082: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], //2082
  2083: [31, 31, 32, 31, 31, 31, 30, 29, 30, 29, 30, 30], //2083
  2084: [31, 31, 32, 31, 31, 30, 30, 30, 29, 30, 30, 30], //2084
  2085: [31, 32, 31, 32, 30, 31, 30, 30, 29, 30, 30, 30], //2085
  2086: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], //2086
  2087: [31, 31, 32, 31, 31, 31, 30, 30, 29, 30, 30, 30], //2087
  2088: [30, 31, 32, 32, 30, 31, 30, 30, 29, 30, 30, 30], //2088
  2089: [30, 32, 31, 32, 31, 30, 30, 30, 29, 30, 30, 30], //2089
};

const daysOfWeek = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const getNepaliYearStartAndEndDates = (year, nepaliMonthDays) => {
  const lastdateofthisyear = nepaliMonthDays[year][11];
  let startDate = changeToEnglishDate(`${year}/01/01`);
  let endDate = changeToEnglishDate(`${year}/12/${lastdateofthisyear}`);
  return { startDate, endDate };
};
const getLastDateOfMonth = (year, month) => {
  if (!nepaliMonthDays[year]) {
    throw new Error(`Invalid year (${year}) provided.`);
  }
  if (month < 1 || month > 12) {
    throw new Error(
      `Invalid month (${month}) provided. Month should be between 1 and 12.`
    );
  }
  const daysInMonth = nepaliMonthDays[year][month - 1];
  return `${year}/${month.toString().padStart(2, "0")}/${daysInMonth.toString().padStart(2, "0")}`;
};

const getFirstDateOfMonth = (year, month) => {
  return `${year}/${month.toString().padStart(2, "0")}/01`;
};

const checkForWeekends = (startDate, endDate, weekendDays) => {
  let currentDate = startDate;
  while (currentDate <= endDate) {
    const dayOfWeek = daysOfWeek[currentDate.getDay()];
    if (weekendDays.includes(dayOfWeek)) {
      throw new Error(`Your selected date range is not a working day.`);
    }
    currentDate.setDate(currentDate.getDate() + 1);
  }
};

module.exports = {
  formattedNepaliDate,
  calculateRemainingMonthsInYear,
  calculatePropertionateLeave,
  changeToNepaliDate,
  formatDateYYYYMMDD,
  changeToNepalidateUTC,
  previousNepaliYear,
  changeToEnglishDate,
  formatDateYYYYMMDDDashed,
  nepaliMonthDays,
  thisyear,
  getNepaliYearStartAndEndDates,
  getYearFromEnglishUTC,
  thismonth,
  prevmonth,
  Nepalimonths,
  yesterday,
  today,
  daysOfWeek,
  checkForWeekends,
  calculateYesterdayWorkHours,
  calculateWorkHoursInRange,
  getWeekStartEnd,
  getLastDateOfMonth,
  getFirstDateOfMonth,
  thisMonthNumber,
  getCurrentBSYear,
  ensureEnglishDate,
};
