const HolidaySchema = require("../model/Holiday/Holiday");
const moment = require("moment");
const { formatDateYYYYMMDD } = require("./dateUtils");

async function get_holiday_date(inputDate, gender) {
  const formatedate = moment.utc(inputDate, "YYYY/MM/DD").format();

  const pipeline = [
    {
      $match: {
        isDeleted: false,
        applicableTo: { $in: ["all", gender] },
        $or: [
          {
            startDate: {
              $lte: new Date(formatedate),
            },
            endDate: {
              $gte: new Date(formatedate),
            },
          },
        ],
      },
    },
    {
      $project: {
        _id: 0,
        startDate: 1,
        endDate: 1,
        holidayName: 1,
      },
    },
  ];

  return await HolidaySchema.aggregate(pipeline);
}

async function get_holiday_date_in_a_range(start, end, gender) {
  const startDate = moment.utc(start, "YYYY/MM/DD").format();

  const endDate = moment.utc(end, "YYYY/MM/DD").format();
  const pipeline = [
    {
      $match: {
        isDeleted: false,
        applicableTo: { $in: ["all", gender] },
        startDate: { $gte: new Date(startDate), $lte: new Date(endDate) },
        endDate: { $gte: new Date(startDate), $lte: new Date(endDate) },
      },
    },
    {
      $project: {
        _id: 0,
        startDate: 1,
        endDate: 1,
        holidayName: 1,
      },
    },
  ];

  const holiday = await HolidaySchema.aggregate(pipeline);

  const filteredDates = holiday.reduce((acc, holiday) => {
    if (holiday.startDate !== holiday.endDate) {
      const datesBetween = findDatesBetween(holiday.startDate, holiday.endDate);
      datesBetween.forEach((date) => {
        if (date >= startDate && date <= endDate) {
          acc.add(formatDateYYYYMMDD(date));
        }
      });
    } else {
      const formattedDate = formatDateYYYYMMDD(holiday.startDate);
      if (formattedDate >= startDate && formattedDate <= endDate) {
        acc.add(formattedDate);
      }
    }
    return acc;
  }, new Set());

  const uniqueDates = [...filteredDates];
  return uniqueDates;
}

function findDatesBetween(startDate, endDate) {
  let currentDate = moment(startDate);
  const dates = [];
  while (currentDate <= endDate) {
    dates.push(currentDate.format("YYYY-MM-DD"));
    currentDate = currentDate.clone().add(1, "days");
  }
  return dates;
}

module.exports = {
  get_holiday_date,
  findDatesBetween,
  get_holiday_date_in_a_range,
};
