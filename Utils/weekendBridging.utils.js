const mongoose = require("mongoose");
const moment = require("moment");
const leaveRepository = require("../model/Leave/leaves");
const { getDatesBetween } = require("./leave.utils");
// // const { isWeekend } = require("../../migration/update_weekend_for_today");

// Get approved leaves for an employee, bounded by +/- 6 months around the target date to handle far-future leave applications
const getApprovedLeavesForEmployee = async (employeeId, newStartDate) => {
    const centerDate = newStartDate ? moment(newStartDate) : moment();
    const startDateLimit = centerDate.clone().subtract(6, 'months').toDate();
    const endDateLimit = centerDate.clone().add(6, 'months').toDate();

    return await leaveRepository.find({
        employeeId: mongoose.Types.ObjectId(employeeId),
        status: "approved",
        endDate: { $gte: startDateLimit },
        startDate: { $lte: endDateLimit }
    }).lean();
};

// Normalize date to YYYY-MM-DD format
const normalizeDate = (date) => {
    if (!date) return null;
    if (date instanceof Date) {
        return moment(date).format("YYYY-MM-DD");
    }
    // Explicitly handle common formats to avoid deprecation warnings
    return moment(date, ["YYYY-MM-DD", "YYYY/MM/DD", "YYYY-MM-DDTHH:mm:ss.SSSZ"]).format("YYYY-MM-DD");
};

// Check if date is weekend using dynamic shift-based detection
const isDateWeekend = async (dateStr, employeeNumber) => {
    try {
        const { isWeekend } = require("../../migration/update_weekend_for_today");
        // Convert YYYY-MM-DD to YYYY/MM/DD for isWeekend function
        const formattedDate = dateStr.replace(/-/g, '/');
        return await isWeekend(formattedDate, employeeNumber);
    } catch (error) {
        // Fallback to basic weekend detection (Saturday=6, Sunday=0)
        const date = new Date(dateStr);
        const dayOfWeek = date.getDay();
        return dayOfWeek === 0 || dayOfWeek === 6;
    }
};

// Get all dates from leave objects, excluding bridge leaves
const getLeaveDateSet = (leaves) => {
    const dateSet = new Set();

    for (const leave of leaves) {
        if (leave.isWeekendBridge) continue;

        const dates = getDatesBetween(leave.startDate, leave.endDate);
        for (const d of dates) {
            dateSet.add(normalizeDate(d));
        }
    }

    return dateSet;
};

// Find weekend days bridged by continuous leaves
// Rules: Start before Thursday, Friday before weekend, Monday after weekend
// Uses dynamic weekend detection based on employee shifts and custom configurations
const findBridgedWeekendDays = async (employeeId, employeeNumber, newStartDate = null, newEndDate = null) => {
    const existingLeaves = await getApprovedLeavesForEmployee(employeeId, newStartDate);

    const newLeaveDates = (newStartDate && newEndDate)
        ? getDatesBetween(normalizeDate(newStartDate), normalizeDate(newEndDate)).map(normalizeDate)
        : [];

    const allLeaveDatesSet = getLeaveDateSet(existingLeaves);
    for (const newDate of newLeaveDates) {
        allLeaveDatesSet.add(newDate);
    }

    const sortedDates = Array.from(allLeaveDatesSet)
        .map(d => moment(d))
        .sort((a, b) => a.valueOf() - b.valueOf());

    if (sortedDates.length === 0) return [];

    const bridgedWeekendDates = new Set();
    const continuousSpans = [];
    let currentSpan = [sortedDates[0]];

    for (let i = 1; i < sortedDates.length; i++) {
        const prevDate = sortedDates[i - 1];
        const currDate = sortedDates[i];

        const diffDays = currDate.diff(prevDate, 'days');

        if (diffDays === 1) {
            currentSpan.push(currDate);
        } else if (diffDays > 1 && diffDays <= 3) {
            let isBridge = true;
            const tempBridgeDates = [];
            for (let j = 1; j < diffDays; j++) {
                const gapDate = prevDate.clone().add(j, 'days');
                const isWkend = await isDateWeekend(gapDate.format("YYYY-MM-DD"), employeeNumber);
                if (!isWkend) {
                    isBridge = false;
                    break;
                }
                tempBridgeDates.push(gapDate.format("YYYY-MM-DD"));
            }

            if (isBridge) {
                currentSpan.push(currDate);
                // Note: We don't add to bridgedWeekendDates here directly.
                // We'll process them after forming spans and applying the start-day rule.
            } else {
                continuousSpans.push([...currentSpan]);
                currentSpan = [currDate];
            }
        } else {
            continuousSpans.push([...currentSpan]);
            currentSpan = [currDate];
        }
    }
    if (currentSpan.length > 0) {
        continuousSpans.push([...currentSpan]);
    }

    for (const span of continuousSpans) {
        const spanStartDate = span[0];
        const spanStartDayOfWeek = spanStartDate.isoWeekday();

        // Rule 2: Span must start before Thursday (1=Mon, 2=Tue, 3=Wed)
        if (spanStartDayOfWeek > 3) {
            continue;
        }

        for (let i = 0; i < span.length - 1; i++) {
            const currentDate = span[i];
            const nextDate = span[i + 1];
            const diffDays = nextDate.diff(currentDate, 'days');

            if (diffDays > 1) {
                let allDaysInGapAreWeekends = true;
                const gapDates = [];
                for (let j = 1; j < diffDays; j++) {
                    const gapDate = currentDate.clone().add(j, 'days');
                    const isWkend = await isDateWeekend(gapDate.format("YYYY-MM-DD"), employeeNumber);
                    if (!isWkend) {
                        allDaysInGapAreWeekends = false;
                        break;
                    }
                    gapDates.push(gapDate.format("YYYY-MM-DD"));
                }

                // Only bridge if the entire gap consists of weekends
                if (allDaysInGapAreWeekends) {
                    gapDates.forEach(d => bridgedWeekendDates.add(d));
                }
            }
        }
    }

    return Array.from(bridgedWeekendDates);
};

module.exports = {
    findBridgedWeekendDays,
    normalizeDate,
    isDateWeekend
};
