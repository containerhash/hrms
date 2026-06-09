const mongoose = require("mongoose");
const { Employee } = require("../../model/Employee/Employee");
const { ZkUserRecord } = require("../../model/Attendance/zkAttendance");
const leaveRepository = require("../../model/Leave/leaves");
const WFHRequestRepository = require("../../model/WFH/wfhrequest");
const {
    changeToEnglishDate,
    changeToNepaliDate,
    getWeekStartEnd,
    formatDateYYYYMMDDDashed
} = require("../../Utils/dateUtils");
const moment = require("moment");
const Logger = require("../../../logger")("managerDashboardController.js");
const { requestAttendace } = require("../../model/Attendance/requestAttendance");
const { PerformanceReview } = require("../../model/PerformanceManagement/PerformanceReview");

// Helper to get employees managed by the current user (including the manager themselves)
const getManagedEmployees = async (managerId) => {
    const managerObjectId = mongoose.Types.ObjectId.isValid(managerId) ? mongoose.Types.ObjectId(managerId) : managerId;
    
    // Get team members (employees who report to this manager)
    const teamMembers = await Employee.find({ reportingManager: managerObjectId, status: "working" }).select("employeeNumber employeeName designation");
    
    // Get manager's own employee record
    const managerRecord = await Employee.findById(managerObjectId).select("employeeNumber employeeName designation");
    
    // Combine manager + team members, remove duplicates by employeeNumber
    const allEmployees = managerRecord ? [managerRecord, ...teamMembers] : teamMembers;
    const uniqueEmployees = [];
    const seen = new Set();
    
    for (const emp of allEmployees) {
        if (!seen.has(emp.employeeNumber)) {
            seen.add(emp.employeeNumber);
            uniqueEmployees.push(emp);
        }
    }
    
    return uniqueEmployees;
};

// 1. Dashboard Stats
const getDashboardStats = async (req, res) => {
    try {
        const { managerId } = req.params;
        const today = new Date();
        const formattedDate = formatDateYYYYMMDDDashed(today); // "YYYY/MM/DD"

        const employees = await getManagedEmployees(managerId);
        const totalTeamSize = employees.length;
        const employeeNumbers = employees.map(e => e.employeeNumber);

        // Fetch attendance for today
        const attendanceRecords = await ZkUserRecord.aggregate([
            { $match: { userSn: { $in: employeeNumbers } } },
            { $unwind: "$attendanceByDate" },
            { $match: { "attendanceByDate.date": formattedDate } }
        ]);

        let present = 0;
        let absent = 0;
        let lateIn = 0;
        let onLeave = 0;
        let wfh = 0;

        // Create a map for quick lookup
        const attendanceMap = new Map();
        attendanceRecords.forEach(record => {
            attendanceMap.set(record.userSn, record.attendanceByDate);
        });

        // Tally stats
        // Note: Logic implies we iterate over ALL managed employees to account for those with NO attendance record (Absent)
        for (const emp of employees) {
            const record = attendanceMap.get(emp.employeeNumber);
            if (record) {
                const status = record.status;
                const morningStatus = record.morningStatus;

                if (status === 'present') present++;
                else if (status === 'absent') absent++;
                else if (status === 'leave' || status === 'halfdayleave') onLeave++;
                else if (status === 'WFH') wfh++;
                
                if (morningStatus === 'Late In') lateIn++;
            } else {
                // No record found implies absent or strictly "no data"
                // Usually absent
                absent++; 
            }
        }

        // Pending Actions
        const managerObjectId = mongoose.Types.ObjectId.isValid(managerId) ? mongoose.Types.ObjectId(managerId) : managerId;
        const pendingLeaves = await leaveRepository.countDocuments({ requestedTo: managerObjectId, status: 'pending' });
        const pendingWFH = await WFHRequestRepository.countDocuments({ wfh_requestedTo: managerObjectId, status: 'pending' });
        const pendingAttendanceRequests = await requestAttendace.countDocuments({ 
            status: 'pending',
            employeeId: { $in: employees.map(e => e._id) }
        });
        const pendingReviews = await PerformanceReview.countDocuments({
            primaryReviewer: managerObjectId,
            status: { $in: ['self_evaluation', 'manager_review', 'peer_review'] },
            isArchived: false
        });

        // Calculate Weekly Average Hours
        const { start: thisWeekStart } = getWeekStartEnd();
        const todayEnd = moment().endOf('day').toDate();
        const startStr = formatDateYYYYMMDDDashed(thisWeekStart);
        const endStr = formatDateYYYYMMDDDashed(todayEnd);

        const weeklyRecords = await ZkUserRecord.aggregate([
            { $match: { userSn: { $in: employeeNumbers } } },
            { $unwind: "$attendanceByDate" },
            { 
                $match: { 
                    "attendanceByDate.date": { $gte: startStr, $lte: endStr },
                    "attendanceByDate.status": { $in: ['present', 'WFH', 'halfdayleave'] },
                    "attendanceByDate.workHour": { $exists: true, $ne: "-", $not: { $size: 0 } }
                } 
            },
            {
                $group: {
                    _id: null,
                    totalHours: { $sum: { $convert: { input: "$attendanceByDate.workHour", to: "double", onError: 0, onNull: 0 } } },
                }
            }
        ]);

        const totalWorkedHours = weeklyRecords.length ? weeklyRecords[0].totalHours : 0;
        const averageWorkedHours = totalTeamSize > 0 ? (totalWorkedHours / totalTeamSize).toFixed(1) : "0.0";

        res.status(200).json({
            success: true,
            stats: {
                totalTeamSize,
                present,
                absent,
                lateIn,
                onLeave,
                wfh,
                pendingActions: pendingLeaves + pendingWFH + pendingAttendanceRequests + pendingReviews,
                pendingLeaves,
                pendingWFH,
                pendingAttendanceRequests,
                pendingReviews,
                averageWorkedHours: `${averageWorkedHours}h`
            }
        });

    } catch (error) {
        Logger.printError(error, req);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

// 2. Team Attendance Today
const getTeamAttendanceToday = async (req, res) => {
    try {
        const { managerId } = req.params;
        const today = new Date();
        const formattedDate = formatDateYYYYMMDDDashed(today);

        const employees = await getManagedEmployees(managerId);
        const employeeNumbers = employees.map(e => e.employeeNumber);

        const attendanceRecords = await ZkUserRecord.aggregate([
            { $match: { userSn: { $in: employeeNumbers } } },
            { $unwind: "$attendanceByDate" },
            { $match: { "attendanceByDate.date": formattedDate } }
        ]);

        const attendanceMap = new Map();
        attendanceRecords.forEach(record => {
            attendanceMap.set(record.userSn, record.attendanceByDate);
        });

        const result = employees.map(emp => {
            const record = attendanceMap.get(emp.employeeNumber);
            return {
                id: emp._id,
                name: emp.employeeName,
                employeeNumber: emp.employeeNumber,
                status: record ? record.status : 'tbd',
                checkIn: record ? record.entryTime : '-',
                checkOut: record ? record.exitTime : '-',
                late: record ? record.morningStatus === 'Late In' : false,
                workHour: record ? record.workHour : '-'
            };
        });

        res.status(200).json({ success: true, data: result });

    } catch (error) {
        Logger.printError(error, req);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

// 2a. Team Attendance by Date
const getTeamAttendanceByDate = async (req, res) => {
    try {
        const { managerId } = req.params;
        const { date } = req.query;

        let formattedDate;
        if (date) {
            formattedDate = date.replace(/-/g, '/');
        } else {
            formattedDate = formatDateYYYYMMDDDashed(new Date());
        }

        const employees = await getManagedEmployees(managerId);
        const employeeNumbers = employees.map(e => e.employeeNumber);

        const attendanceRecords = await ZkUserRecord.aggregate([
            { $match: { userSn: { $in: employeeNumbers } } },
            { $unwind: "$attendanceByDate" },
            { $match: { "attendanceByDate.date": formattedDate } }
        ]);

        const attendanceMap = new Map();
        attendanceRecords.forEach(record => {
            attendanceMap.set(record.userSn, record.attendanceByDate);
        });

        const result = employees.map(emp => {
            const record = attendanceMap.get(emp.employeeNumber);
            return {
                id: emp._id,
                name: emp.employeeName,
                employeeNumber: emp.employeeNumber,
                designation: emp.designation?.title || '',
                status: record ? record.status : 'absent',
                checkIn: record ? record.entryTime : '-',
                checkOut: record ? record.exitTime : '-',
                late: record ? record.morningStatus === 'Late In' : false,
                workHour: record ? record.workHour : '-',
                morningStatus: record ? record.morningStatus : '',
                eveningStatus: record ? record.eveningStatus : '',
                clockIn: record ? record.entryTime : '-',
                clockOut: record ? record.exitTime : '-',
                workHourDisplay: record ? record.workHour : '-'
            };
        });

        let present = 0, absent = 0, leave = 0, wfh = 0, lateIn = 0, earlyOut = 0, timelyIn = 0, timelyOut = 0;
        
        result.forEach(emp => {
            if (emp.status === 'present') present++;
            else if (emp.status === 'absent') absent++;
            else if (emp.status === 'leave' || emp.status === 'halfdayleave') leave++;
            else if (emp.status === 'WFH') wfh++;

            if (emp.morningStatus === 'Late In') lateIn++;
            else if (emp.morningStatus === 'Timely In') timelyIn++;

            if (emp.eveningStatus === 'Early Out') earlyOut++;
            else if (emp.eveningStatus === 'Timely Out') timelyOut++;
        });

        res.status(200).json({ 
            success: true, 
            data: result,
            stats: {
                totalEmployee: employees.length,
                present,
                absentUser: absent,
                leave,
                WFH: wfh,
                lateIn,
                timleyIn: timelyIn,
                timleyOut: timelyOut,
                EarlyOut: earlyOut
            }
        });

    } catch (error) {
        Logger.printError(error, req);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

// 3. Pending Actions
const getPendingActions = async (req, res) => {
    try {
        const { managerId } = req.params;
        const managerObjectId = mongoose.Types.ObjectId.isValid(managerId) ? mongoose.Types.ObjectId(managerId) : managerId;
        const employees = await getManagedEmployees(managerObjectId);

        const leaves = await leaveRepository.find({ requestedTo: managerObjectId, status: 'pending' })
            .populate('employeeId', 'employeeName employeeNumber designation')
            .populate('leaveTypeId', 'name');
        
        const wfh = await WFHRequestRepository.find({ wfh_requestedTo: managerObjectId, status: 'pending' })
            .populate('employeeId', 'employeeName employeeNumber designation');

        const attendanceRequests = await requestAttendace.find({ 
            status: 'pending',
            employeeId: { $in: employees.map(e => e._id) }
        }).populate('employeeId', 'employeeName employeeNumber designation');

        const reviewRequests = await PerformanceReview.find({
            primaryReviewer: managerObjectId,
            status: { $in: ['self_evaluation', 'manager_review', 'peer_review'] },
            isArchived: false
        }).populate('employee', 'employeeName employeeNumber designation');

        const pendingLeaves = leaves.map(l => ({
            type: 'Leave',
            id: l._id,
            employeeName: l.employeeId?.employeeName || 'Unknown',
            category: l.leaveTypeId?.name || 'General Leave',
            startDate: l.startDate,
            endDate: l.endDate,
            reason: l.reason,
            createdAt: l.createdAt
        }));

        const pendingWFH = wfh.map(w => ({
            type: 'WFH',
            id: w._id,
            employeeName: w.employeeId?.employeeName || 'Unknown',
            category: 'Work From Home',
            startDate: w.startDate,
            endDate: w.endDate,
            reason: w.reason,
            createdAt: w.createdAt
        }));

        const pendingAttendance = attendanceRequests.map(a => ({
            type: 'Attendance',
            id: a._id,
            employeeName: a.employeeId?.employeeName || 'Unknown',
            category: 'Attendance Update',
            createdAt: a.updatedAt
        }));

        const pendingReviews = reviewRequests.map(r => ({
            type: 'Review',
            id: r._id,
            employeeName: r.employee?.employeeName || 'Unknown',
            category: `${r.reviewType.toUpperCase()} Review`,
            createdAt: r.createdAt
        }));

        res.status(200).json({ 
            success: true, 
            data: [...pendingLeaves, ...pendingWFH, ...pendingAttendance, ...pendingReviews] 
        });

    } catch (error) {
        Logger.printError(error, req);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

const Holiday = require("../../model/Holiday/Holiday");

// Helper to calculate working days in a range (excluding weekends and holidays)
const getWorkingDaysCount = async (start, end) => {
    // 1. Fetch holidays in range
    const holidays = await Holiday.find({
        isDeleted: false,
        $or: [
            { startDate: { $lte: end, $gte: start } },
            { endDate: { $lte: end, $gte: start } },
            { startDate: { $lte: start }, endDate: { $gte: end } }
        ]
    });

    const holidayDates = new Set();
    holidays.forEach(h => {
        let curr = moment(h.startDate);
        const hEnd = moment(h.endDate);
        while (curr.isSameOrBefore(hEnd)) {
            if (curr.isBetween(start, end, 'day', '[]')) {
                holidayDates.add(curr.format('YYYY-MM-DD'));
            }
            curr.add(1, 'days');
        }
    });

    // 2. Iterate days
    let count = 0;
    let curr = moment(start);
    const endM = moment(end);

    while (curr.isSameOrBefore(endM)) {
        const day = curr.day();
        const dateStr = curr.format('YYYY-MM-DD');

        // Check if weekend (Sat=6, Sun=0) or Holiday
        if (day !== 0 && day !== 6 && !holidayDates.has(dateStr)) {
            count++;
        }
        curr.add(1, 'days');
    }
    return count;
};

// 4. Team Productivity (Weekly)
const getTeamProductivity = async (req, res) => {
    try {
        const { managerId } = req.params;
        const employees = await getManagedEmployees(managerId);
        const employeeNumbers = employees.map(e => e.employeeNumber);

        // Date Ranges
        const { start: thisWeekStart, end: thisWeekEnd } = getWeekStartEnd();
        
        // "This Week" Expected should be "So Far" (up to end of today)
        const today = new Date();
        const thisWeekEndEffective = moment(today).isBefore(thisWeekEnd) ? today : thisWeekEnd;

        // Last Week
        const lastWeekStart = moment(thisWeekStart).subtract(7, 'days').toDate();
        const lastWeekEnd = moment(thisWeekEnd).subtract(7, 'days').toDate();

        // 1. Calculate Working Days
        const workingDaysThisWeek = await getWorkingDaysCount(thisWeekStart, thisWeekEndEffective);
        const workingDaysLastWeek = await getWorkingDaysCount(lastWeekStart, lastWeekEnd);

        // 2. Fetch Actual Hours
        const toDateStr = (date) => formatDateYYYYMMDDDashed(date);
        
        const fetchHours = async (start, end) => {
            const startStr = toDateStr(start);
            const endStr = toDateStr(end);
            
            const records = await ZkUserRecord.aggregate([
                { $match: { userSn: { $in: employeeNumbers } } },
                { $unwind: "$attendanceByDate" },
                { 
                    $match: { 
                        "attendanceByDate.date": { $gte: startStr, $lte: endStr },
                        "attendanceByDate.status": { $in: ['present', 'WFH', 'halfdayleave'] },
                        "attendanceByDate.workHour": { $exists: true, $ne: "-", $not: { $size: 0 } }
                    } 
                },
                {
                    $group: {
                        _id: null,
                        totalHours: { $sum: { $convert: { input: "$attendanceByDate.workHour", to: "double", onError: 0, onNull: 0 } } },
                    }
                }
            ]);
            return records.length ? records[0].totalHours : 0;
        };

        const thisWeekWorked = await fetchHours(thisWeekStart, thisWeekEndEffective);
        const lastWeekWorked = await fetchHours(lastWeekStart, lastWeekEnd);

        const STANDARD_WORK_HOURS = 9;
        const TEAM_SIZE = employees.length || 1;

        const thisWeekExpected = TEAM_SIZE * workingDaysThisWeek * STANDARD_WORK_HOURS;
        const lastWeekExpected = TEAM_SIZE * workingDaysLastWeek * STANDARD_WORK_HOURS;

        res.status(200).json({
            success: true,
            thisWeek: {
                workedHours: thisWeekWorked.toFixed(2),
                expectedHours: thisWeekExpected.toFixed(2),
                averageWorkedHours: (thisWeekWorked / TEAM_SIZE).toFixed(2),
                productivityPercentage: thisWeekExpected ? ((thisWeekWorked / thisWeekExpected) * 100).toFixed(2) : 0
            },
            lastWeek: {
                workedHours: lastWeekWorked.toFixed(2),
                expectedHours: lastWeekExpected.toFixed(2),
                averageWorkedHours: (lastWeekWorked / TEAM_SIZE).toFixed(2),
                productivityPercentage: lastWeekExpected ? ((lastWeekWorked / lastWeekExpected) * 100).toFixed(2) : 0
            }
        });

    } catch (error) {
        Logger.printError(error, req);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

// 5. Employees on Leave Today
const getEmployeesOnLeaveToday = async (req, res) => {
    try {
        const { managerId } = req.params;
        const today = new Date(); 
        
        const employees = await getManagedEmployees(managerId);
        const employeeIds = employees.map(e => e._id);

        const startOfDay = moment(today).startOf('day').toDate();
        const endOfDay = moment(today).endOf('day').toDate();

        const leaves = await leaveRepository.find({
            employeeId: { $in: employeeIds },
            status: 'approved',
            startDate: { $lte: endOfDay },
            endDate: { $gte: startOfDay }
        }).populate('employeeId', 'employeeName designation').populate('leaveTypeId', 'name');

        const result = leaves.map(l => ({
            id: l.employeeId._id,
            name: l.employeeId.employeeName,
            designation: l.employeeId.designation?.title || 'N/A', 
            leaveType: l.leaveTypeId?.name,
            isHalfDay: l.isHalfLeave
        }));

        res.status(200).json({ success: true, data: result });

    } catch (error) {
        Logger.printError(error, req);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

// 6. Upcoming Leaves
const getUpcomingLeaves = async (req, res) => {
    try {
        const { managerId } = req.params;
        const today = moment().startOf('day').toDate();

        const employees = await getManagedEmployees(managerId);
        const employeeIds = employees.map(e => e._id);

        const leaves = await leaveRepository.find({
            employeeId: { $in: employeeIds },
            status: 'approved',
            startDate: { $gt: today }
        })
        .sort({ startDate: 1 })
        .limit(10)
        .populate('employeeId', 'employeeName')
        .populate('leaveTypeId', 'name');

        const result = leaves.map(l => ({
            name: l.employeeId.employeeName,
            leaveType: l.leaveTypeId?.name,
            startDate: changeToNepaliDate(l.startDate),
            endDate: changeToNepaliDate(l.endDate),
            days: l.totalLeaveDays
        }));

        res.status(200).json({ success: true, data: result });

    } catch (error) {
        Logger.printError(error, req);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

// 7. Manager Insights
const getManagerInsights = async (req, res) => {
    try {
        const { managerId } = req.params;
        const employees = await getManagedEmployees(managerId);
        const employeeNumbers = employees.map(e => e.employeeNumber);

        const { start: thisWeekStart } = getWeekStartEnd();
        const startStr = formatDateYYYYMMDDDashed(thisWeekStart); // "YYYY/MM/DD"
        const todayStr = formatDateYYYYMMDDDashed(new Date());

        const alerts = [];

        // Insight 1: Frequent Latecomers (>3 times this week)
        const lateRecords = await ZkUserRecord.aggregate([
            { $match: { userSn: { $in: employeeNumbers } } },
            { $unwind: "$attendanceByDate" },
            { 
                $match: { 
                    "attendanceByDate.date": { $gte: startStr, $lte: todayStr },
                    "attendanceByDate.morningStatus": "Late In"
                } 
            },
            {
                $group: {
                    _id: "$userSn",
                    count: { $sum: 1 }
                }
            },
            { $match: { count: { $gt: 3 } } }
        ]);

        for (const r of lateRecords) {
            const emp = employees.find(e => e.employeeNumber === r._id);
            if (emp) alerts.push({ type: 'Late', message: `${emp.employeeName} was late ${r.count} times this week.` });
        }

        // Insight 2: Leave Spike Next Week
        const nextWeekStart = moment().add(1, 'week').startOf('isoWeek').toDate();
        const nextWeekEnd = moment().add(1, 'week').endOf('isoWeek').toDate();
        const employeeIds = employees.map(e => e._id);
        const managerObjectId = mongoose.Types.ObjectId.isValid(managerId) ? mongoose.Types.ObjectId(managerId) : managerId;

        const nextWeekLeaves = await leaveRepository.countDocuments({
            employeeId: { $in: employeeIds },
            status: 'approved',
            startDate: { $lte: nextWeekEnd },
            endDate: { $gte: nextWeekStart }
        });

        if (nextWeekLeaves > 3) {
            alerts.push({ type: 'Leave Spike', message: `High leave volume detected next week (${nextWeekLeaves} employees).` });
        }

        res.status(200).json({ success: true, data: alerts });

    } catch (error) {
        Logger.printError(error, req);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

// 8. Team Monthly Attendance
const getTeamMonthlyAttendance = async (req, res) => {
    try {
        const { managerId } = req.params;
        const { month } = req.query; // Expect "YYYY-MM" (English) or null
        
        // Use English Month/Year
        const dateObj = new Date();
        const currentMonth = `${dateObj.getFullYear()}/${(dateObj.getMonth() + 1).toString().padStart(2, '0')}`;
        const queryMonth = month ? month.replace(/-/g, '/') : currentMonth; // Ensure YYYY/MM

        const startPattern = `${queryMonth}/01`;
        const endPattern = `${queryMonth}/31`; 

        const employees = await getManagedEmployees(managerId);
        const employeeNumbers = employees.map(e => e.employeeNumber);

        const records = await ZkUserRecord.aggregate([
            { $match: { userSn: { $in: employeeNumbers } } },
            { $unwind: "$attendanceByDate" },
            { 
                $match: { 
                    "attendanceByDate.date": { $gte: startPattern, $lte: endPattern }
                } 
            },
            {
                $group: {
                    _id: "$userSn",
                    records: { $push: "$attendanceByDate" }
                }
            }
        ]);

        const result = employees.map(emp => {
            const data = records.find(r => r._id === emp.employeeNumber);
            const attendance = data ? data.records : [];
            
            // Calculate Summary
            const summary = {
                present: 0,
                absent: 0,
                late: 0,
                leave: 0,
                wfh: 0,
                weekend: 0
            };

            attendance.forEach(record => {
                if (record.status === 'present') summary.present++;
                else if (record.status === 'absent') summary.absent++;
                else if (record.status === 'leave' || record.status === 'halfdayleave') summary.leave++;
                else if (record.status === 'WFH') summary.wfh++;
                else if (record.status === 'weekend') summary.weekend++;
                
                if (record.morningStatus === 'Late In') summary.late++;
            });

            return {
                id: emp._id,
                name: emp.employeeName,
                attendance,
                summary
            };
        });

        res.status(200).json({ success: true, data: result });

    } catch (error) {
        Logger.printError(error, req);
        res.status(500).json({ success: false, message: "Server error", error: error.message });
    }
};

module.exports = {
    getDashboardStats,
    getTeamAttendanceToday,
    getTeamAttendanceByDate,
    getPendingActions,
    getTeamProductivity,
    getEmployeesOnLeaveToday,
    getUpcomingLeaves,
    getManagerInsights,
    getTeamMonthlyAttendance
};
