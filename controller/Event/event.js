const Event = require("../../model/Event/event");
const { Employee } = require("../../model/Employee/Employee");
const Holiday = require("../../model/Holiday/Holiday");
const Leave = require("../../model/Leave/leaves");
const NepaliDate = require("nepali-date-converter");
const { changeToNepaliDate } = require("../../Utils/dateUtils");
const Logger = require("./../../../logger")("controller/Event/event.js");
const createEvent = async (req, res) => {
  try {
    const event = await Event.create(req.body);
    res.status(200).json({ event, success: true });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something went wrong", e });
  }
};

const getAllEvent = async (req, res) => {
  try {
    const events = await Event.find({});
    res.status(200).json({ events });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error });
  }
};

const updateEvent = async (req, res) => {
  const { id } = req.params;
  try {
    const event = await Event.findByIdAndUpdate(id, req.body, {
      new: true,
    });
    res.status(201).json({ event, success: true, message: "Event Updated" });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "internal Server Error", error });
  }
};

const deleteEvent = async (req, res) => {
  const { id } = req.params;
  try {
    const event = await Event.findByIdAndDelete(id);
    if (!event) {
      return res.status(500).json({ message: "Event Not Found" });
    }
    res.status(200).json({
      event,
      success: true,
      message: "Event Deleted Successfully",
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, message: "internal Server Error", error });
  }
};

const upcomingEvents = async (req, res) => {
  const nepaliDate = new NepaliDate(new Date());
  const year = nepaliDate.getYear();
  const month = (nepaliDate.getMonth() + 1).toString().padStart(2, "0");
  const day = nepaliDate.getDate().toString().padStart(2, "0");
  const currentDate = `${year}/${month}/${day}`;
  try {
    // Get all events, employees with DOB, upcoming holidays, and user's upcoming leaves
    const [events, employees, holidays, leaves] = await Promise.all([
      Event.find({ date: { $gte: currentDate } }),
      Employee.find({ status: "working" }), // Only fetch working employees
      Holiday.find({ startDate: { $gte: currentDate } }),
      Leave.find({ 
        employeeId: req.user.empId,
        status: "approved",
        startDate: { $gte: new Date() }
      }).populate('leaveTypeId'),
    ]);

    // Extract the date from each event, DOB from each employee, and holiday date
    const upcomingEvents = events
      .filter((event) => {
        const eventDate = event.date;
        if (!eventDate) return false;
        const eventMonth = eventDate.split("/")[1];
        return eventMonth === month;
      })
      .map((event) => event);
    const upcomingDOB = employees
      .filter((employee) => {
        const employeeDOB = employee.dob;
        if (!employeeDOB) return false;
        const dobMonth = employeeDOB.split("/")[1];
        return dobMonth === month;
      })
      .map((employee) => {
        const { employeeName, dob } = employee;
        return { employeeName, dob };
      })
      .sort((a, b) => {
        const dateA = parseInt(a.dob.split("/")[2]);
        const dateB = parseInt(b.dob.split("/")[2]);
        return dateA - dateB;
      });

    const upcomingHolidays = holidays
      .filter((holiday) => {
        const holidayDate = holiday.startDate;
        if (!holidayDate) return false;
        const holidayMonth = holidayDate.split("/")[1];
        return holidayMonth === month;
      })
      .map((holiday) => holiday);

    // Process upcoming leaves for the current user
    const upcomingLeaves = leaves
      .filter((leave) => {
        // Convert leave dates to Nepali format for month comparison
        const leaveStartDateNepali = changeToNepaliDate(leave.startDate);
        if (!leaveStartDateNepali) return false;
        const leaveMonth = leaveStartDateNepali.split("-")[1];
        return leaveMonth === month;
      })
      .map((leave) => {
        const nepaliStartDate = changeToNepaliDate(leave.startDate);
        const nepaliEndDate = changeToNepaliDate(leave.endDate);
        return {
          _id: leave._id,
          leaveType: leave.leaveTypeId?.name || 'Leave',
          startDate: nepaliStartDate || leave.startDate,
          endDate: nepaliEndDate || leave.endDate,
          reason: leave.reason,
          totalLeaveDays: leave.totalLeaveDays,
          status: leave.status
        };
      })
      .sort((a, b) => {
        const dateA = new Date(a.startDate);
        const dateB = new Date(b.startDate);
        return dateA - dateB;
      });

    res.status(200).json({
      events: upcomingEvents,
      dob: upcomingDOB,
      holidays: upcomingHolidays,
      leaves: upcomingLeaves,
    });
  } catch (err) {
    Logger.printError(err, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

module.exports = {
  createEvent,
  getAllEvent,
  updateEvent,
  deleteEvent,
  upcomingEvents,
};
