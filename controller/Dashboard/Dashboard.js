const mongoose = require("mongoose");
const { Employee } = require("../../model/Employee/Employee");
const applicantModel = require("../../model/Jobs/Applicant");
const jobModel = require("../../model/Jobs/Job");
const WFHGroupRepository = require("../../model/WFH/wfhgroup");
const Logger = require("./../../../logger")("dashboardcontroller.js");

const getGenderRatio = async (req, res) => {
  try {
    const counts = await Employee.aggregate([
      {
        $group: {
          _id: "$gender",
          count: { $sum: 1 },
        },
      },
    ]);

    const genderCountMap = counts.reduce(
      (acc, cur) => {
        acc[cur._id] = cur.count;
        return acc;
      },
      { male: 0, female: 0, other: 0 }
    );

    const totalGenderCount =
      genderCountMap.male + genderCountMap.female + genderCountMap.other;

    const malePercentage = totalGenderCount
      ? Math.round((genderCountMap.male / totalGenderCount) * 100)
      : 0;
    const femalePercentage = totalGenderCount
      ? Math.round((genderCountMap.female / totalGenderCount) * 100)
      : 0;
    const otherPercentage = totalGenderCount
      ? Math.round((genderCountMap.other / totalGenderCount) * 100)
      : 0;

    const genderRatio = {
      maleEmployeeCount: genderCountMap.male,
      femaleEmployeeCount: genderCountMap.female,
      otherEmployeeCount: genderCountMap.other,
      malePercentage,
      femalePercentage,
      otherPercentage,
    };

    res.status(200).json({ message: "gender ratio percentage", genderRatio });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: "Something went wrong" });
  }
};

const getStartOfPreviousMonth = () => {
  const today = new Date();
  let year = today.getFullYear();
  let month = today.getMonth() - 1;

  if (month < 0) {
    // If the calculated month is negative, adjust the year and month accordingly
    year -= 1;
    month = 11;
  }

  return new Date(year, month, 1);
};

const getDashboardData = async (req, res) => {
  try {


    // Helper function to get last 12 months with month abbreviations
    const getLast12Months = () => {
      const months = [];
      const date = new Date();
      date.setDate(1); // Set to first day of current month
      for (let i = 0; i < 12; i++) {
        months.unshift(new Date(date)); // Add a copy of the date
        date.setMonth(date.getMonth() - 1);
      }
      return months;
    };

    const last12Months = getLast12Months();

    // Prepare monthlyData array
    const monthlyData = [];

    for (const monthDate of last12Months) {
      const year = monthDate.getFullYear();
      const month = monthDate.getMonth();

      // Start and end of the month
      const startOfMonth = new Date(year, month, 1);
      const endOfMonth = new Date(year, month + 1, 0, 23, 59, 59, 999);

      // Total employees at end of month (TE)
      const totalEmployees = await Employee.countDocuments({
        createdAt: { $lte: endOfMonth },
      });

      // New joiners in the month (NJ)
      const newJoiners = await Employee.countDocuments({
        createdAt: { $gte: startOfMonth, $lte: endOfMonth },
      });

      // Resignations in the month (RE)
      const resignations = await Employee.countDocuments({
        status: "resigned",
        updatedAt: { $gte: startOfMonth, $lte: endOfMonth },
      });

      monthlyData.push({
        date: monthDate.toLocaleString("en-US", { month: "short" }),
        TE: totalEmployees,
        NJ: newJoiners,
        RE: resignations,
      });
    }

    // Monthly context setup
    const now = new Date();
    const startOfCurrentMonth = new Date(now.getFullYear(), now.getMonth(), 1);
    const startOfLastMonth = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const endOfLastMonth = new Date(
      now.getFullYear(),
      now.getMonth(),
      0,
      23,
      59,
      59,
      999
    );

    // TOTAL EMPLOYEES
    const totalEmployeesNow = await Employee.countDocuments({});
    const totalEmployeesLastMonth = await Employee.countDocuments({
      createdAt: { $lte: endOfLastMonth },
    });

    // NEW JOINERS
    const newJoinedThisMonth = await Employee.countDocuments({
      createdAt: { $gte: startOfCurrentMonth },
    });
    const newJoinedLastMonth = await Employee.countDocuments({
      createdAt: { $gte: startOfLastMonth, $lte: endOfLastMonth },
    });

    // RESIGNED EMPLOYEES
    const resignedThisMonth = await Employee.countDocuments({
      status: "resigned",
      updatedAt: { $gte: startOfCurrentMonth },
    });
    const resignedLastMonth = await Employee.countDocuments({
      status: "resigned",
      updatedAt: { $gte: startOfLastMonth, $lte: endOfLastMonth },
    });

    // WORKING EMPLOYEES NOW
    const totalWorkingEmployeesNow = await Employee.countDocuments({
      status: "working",
    });

    // WORKING EMPLOYEES LAST MONTH (Reconstructed)
    // Formula: Working Now = Working Last Month + Joined This Month - Resigned This Month
    // Solving for Last Month: Working Last Month = Working Now - Joined + Resigned
    // OR equivalently: Working Last Month = Working Now + Resigned - Joined
    const totalWorkingEmployeesLastMonth =
      totalWorkingEmployeesNow + resignedThisMonth - newJoinedThisMonth;

    // A. JOINING RATE
    // Rate = New joiners as % of LAST month's workforce (standard HR practice)
    let totalEmpGrowthPercentage = 0;
    if (totalWorkingEmployeesLastMonth > 0) {
      totalEmpGrowthPercentage =
        Math.round(
          (newJoinedThisMonth / totalWorkingEmployeesLastMonth) * 100 * 100
        ) / 100;
    }

    let totalEmpGrowthStatus = "Stable";
    if (newJoinedThisMonth > newJoinedLastMonth) {
      totalEmpGrowthStatus = "Growth";
    } else if (newJoinedThisMonth < newJoinedLastMonth) {
      totalEmpGrowthStatus = "Decline";
    }

    // B. WORKING GROWTH (MoM Change)
    let totalWorkingEmpGrowthPercentage = 0;
    if (totalWorkingEmployeesLastMonth > 0) {
      totalWorkingEmpGrowthPercentage =
        Math.round(
          ((totalWorkingEmployeesNow - totalWorkingEmployeesLastMonth) /
            totalWorkingEmployeesLastMonth) *
          100 *
          100
        ) / 100;
    }

    let totalWorkingEmpGrowthStatus = "Stable";
    if (totalWorkingEmpGrowthPercentage > 0) {
      totalWorkingEmpGrowthStatus = "Growth";
    } else if (totalWorkingEmpGrowthPercentage < 0) {
      totalWorkingEmpGrowthStatus = "Decline";
    }

    // C. RESIGNATION RATE (Turnover)
    // Rate = Resignations as % of LAST month's workforce (standard HR practice)
    let totalResignedEmpGrowthPercentage = 0;
    if (totalWorkingEmployeesLastMonth > 0) {
      totalResignedEmpGrowthPercentage =
        Math.round(
          (resignedThisMonth / totalWorkingEmployeesLastMonth) * 100 * 100
        ) / 100;
    }

    let totalResignedEmpGrowthStatus = "Stable";
    if (resignedThisMonth > resignedLastMonth) {
      totalResignedEmpGrowthStatus = "Growth";
    } else if (resignedThisMonth < resignedLastMonth) {
      totalResignedEmpGrowthStatus = "Decline";
    }

    // Monthly resignation count for display
    const totalResignedEmployeesNow = resignedThisMonth;

    // OPEN VACANCIES (Already updated in previous step, but re-integrating for completeness)
    const openVacancyLastMonth = await jobModel.countDocuments({
      createdAt: { $lte: endOfLastMonth },
      status: "open",
    });
    const openVacancyNow = await jobModel.countDocuments({ status: "open" });

    let openVacancyGrowthPercentage = 0;
    if (openVacancyLastMonth !== 0) {
      openVacancyGrowthPercentage =
        Math.round(
          ((openVacancyNow - openVacancyLastMonth) / openVacancyLastMonth) *
          100 *
          100
        ) / 100;
    } else {
      openVacancyGrowthPercentage = 0;
    }

    let openVacancyGrowthStatus = "Stable";
    if (openVacancyGrowthPercentage > 0) {
      openVacancyGrowthStatus = "Growth";
    } else if (openVacancyGrowthPercentage < 0) {
      openVacancyGrowthStatus = "Decline";
    }

    // JOB VIEWS
    const currentMonthJobViews = await jobModel
      .find({
        createdAt: { $lte: now },
        status: "open",
      })
      .select("jobView");

    const previousMonthJobViews = await jobModel
      .find({
        createdAt: { $lte: endOfLastMonth },
        status: "open",
      })
      .select("jobView");

    const totalJobViewsCurrentMonth = currentMonthJobViews.reduce(
      (sum, job) => sum + job.jobView,
      0
    );
    const totalJobViewsPreviousMonth = previousMonthJobViews.reduce(
      (sum, job) => sum + job.jobView,
      0
    );

    let jobViewGrowthPercentage = 0;
    if (totalJobViewsPreviousMonth !== 0) {
      jobViewGrowthPercentage =
        Math.round(
          ((totalJobViewsCurrentMonth - totalJobViewsPreviousMonth) /
            totalJobViewsPreviousMonth) *
          100 *
          100
        ) / 100;
    } else {
      jobViewGrowthPercentage = 0;
    }

    let jobViewGrowthStatus = "Stable";
    if (jobViewGrowthPercentage > 0) {
      jobViewGrowthStatus = "Growth";
    } else if (jobViewGrowthPercentage < 0) {
      jobViewGrowthStatus = "Decline";
    }

    // APPLICANTS
    const totalApplicantsLastMonth = await applicantModel.countDocuments({
      createdAt: { $lte: endOfLastMonth },
    });
    const totalApplicantsNow = await applicantModel.countDocuments({});

    let totalApplicantsGrowthPercentage = 0;
    if (totalApplicantsLastMonth !== 0) {
      totalApplicantsGrowthPercentage =
        Math.round(
          ((totalApplicantsNow - totalApplicantsLastMonth) /
            totalApplicantsLastMonth) *
          100 *
          100
        ) / 100;
    } else {
      totalApplicantsGrowthPercentage = 0;
    }

    let totalApplicantsGrowthStatus = "Stable";
    if (totalApplicantsGrowthPercentage > 0) {
      totalApplicantsGrowthStatus = "Growth";
    } else if (totalApplicantsGrowthPercentage < 0) {
      totalApplicantsGrowthStatus = "Decline";
    }

    // TOTAL APPLICANTS WITH GROWTH/DECLINE ENDS HERE

    // Add interview and confirmed applicants counts
    const interviewsInProgress = await Interview.countDocuments({
      status: "Scheduled",
    });

    // Use Applicant model for confirmed applicants with status "confirmed"
    const ApplicantModel = require("../../model/Jobs/Applicant");
    const confirmedApplicants = await ApplicantModel.countDocuments({
      status: "confirmed",
    });

    const dashboardAnalyticsData = {
      totalEmployeesNow,
      totalEmpGrowthPercentage,
      totalEmpGrowthStatus,
      newJoinedThisMonth,
      totalWorkingEmployeesNow,
      totalWorkingEmpGrowthPercentage,
      totalWorkingEmpGrowthStatus,
      totalResignedEmployeesNow,
      totalResignedEmpGrowthPercentage,
      totalResignedEmpGrowthStatus,
      openVacancyNow,
      openVacancyGrowthPercentage,
      openVacancyGrowthStatus,
      totalJobViewsCurrentMonth,
      jobViewGrowthPercentage,
      jobViewGrowthStatus,
      totalApplicantsNow,
      totalApplicantsGrowthPercentage,
      totalApplicantsGrowthStatus,
      interviewsInProgress,
      confirmedApplicants,
      monthlyData,
    };

    res.status(200).json({
      message: "dashboardAnalyticsData successfully calculated",
      dashboardAnalyticsData,
    });
  } catch (error) {
    Logger.printInfo(`Error: ${error}`);
    res.status(500).json({ error: "Something went wrong" });
  }
};

const getCountByDesignation = async (req, res) => {
  try {
    const allDesignation = await Employee.aggregate([
      {
        $match: { status: "working" }, // Filter employees with status 'working'
      },
      {
        $lookup: {
          from: "designations",
          localField: "designation",
          foreignField: "_id",
          as: "designation",
        },
      },
      {
        $unwind: "$designation",
      },
      {
        $group: {
          _id: "$designation",
          designationName: { $first: "$designation.title" }, // Use $first to get the title from the first document in the group
          count: { $sum: 1 },
        },
      },
      {
        $project: {
          _id: 0, // Exclude the default _id field
          designationName: 1,
          count: 1, // Include the count field
        },
      },
      {
        $sort: { count: -1 }, // Sort by count in descending order
      },
    ]);

    if (!allDesignation || allDesignation.length === 0) {
      return res.status(404).json({
        message: "No working designations found",
      });
    }

    res.status(200).json({
      message: "All working designations with their counts",
      allDesignation,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      error: "Internal Server Error",
      message: error.message,
    });
  }
};

const getEmployeeAttendanceCount = async (req, res) => {
  try {
    res.status(501).json({ error: "Not implemented" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: "Something went wrong" });
  }
};

const getWorkingFormat = async (req, res) => {
  try {
    const groups = await WFHGroupRepository.find({
      wfh_group_type: { $in: ["regular", "partial"] },
    });

    let wfhRegular = 0;
    let wfhPartial = 0;

    groups.forEach((group) => {
      if (group.wfh_group_type === "regular") {
        wfhRegular += group.applicableTo.length;
      } else if (group.wfh_group_type === "partial") {
        wfhPartial += group.applicableTo.length;
      }
    });

    // Count employees working from office: employees with status "working" excluding those in any WFH group
    const allWfhEmployeeIds = groups.reduce((acc, group) => {
      group.applicableTo.forEach((item) => {
        acc.add(item.employeeId.toString());
      });
      return acc;
    }, new Set());

    const officeCount = await Employee.countDocuments({
      status: "working",
      _id: { $nin: Array.from(allWfhEmployeeIds) },
    });

    res.status(200).json({ wfhRegular, wfhPartial, officeCount });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: "Something went wrong" });
  }
};

const getEmployeeCountByProjectDept = async (req, res) => {
  try {
    const aggregationResult = await Employee.aggregate([
      {
        $match: { status: "working" },
      },
      {
        $lookup: {
          from: "projects",
          localField: "project",
          foreignField: "_id",
          as: "project",
        },
      },
      {
        $unwind: {
          path: "$project",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $lookup: {
          from: "departments",
          localField: "department",
          foreignField: "_id",
          as: "department",
        },
      },
      {
        $unwind: {
          path: "$department",
          preserveNullAndEmptyArrays: true,
        },
      },
      {
        $group: {
          _id: {
            projectId: "$project._id",
            projectName: "$project.projectName",
            departmentName: "$department.departmentName",
          },
          count: { $sum: 1 },
        },
      },
      {
        $sort: { "_id.projectName": 1, "_id.departmentName": 1 },
      },
    ]);

    // Transform aggregation result to desired format
    const projectMap = new Map();

    aggregationResult.forEach(({ _id, count }) => {
      const { projectName, departmentName } = _id;
      if (!projectMap.has(projectName)) {
        projectMap.set(projectName, { projectName, departmentCounts: {} });
      }
      projectMap.get(projectName).departmentCounts[departmentName] = count;
    });

    const result = Array.from(projectMap.values());

    res.status(200).json(result);
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: "Something went wrong" });
  }
};

const getRecruitmentProgress = async (req, res) => {
  try {
    // Aggregate applicants with their latest interview status
    const recruitmentProgress = await applicantModel.aggregate([
      {
        $lookup: {
          from: "interviews",
          localField: "_id",
          foreignField: "applicantId",
          as: "interviews",
        },
      },
      {
        $addFields: {
          latestInterview: { $arrayElemAt: ["$interviews", -1] },
        },
      },
      {
        $addFields: {
          status: {
            $cond: [
              { $eq: ["$latestInterview.status", "Scheduled"] },
              "Interview Scheduled",
              "$status",
            ],
          },
        },
      },
      {
        $project: {
          key: { $toString: "$_id" },
          name: "$fullName",
          position: 1,
          status: 1,
        },
      },
    ]);

    res.status(200).json(recruitmentProgress);
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: "Something went wrong" });
  }
};

const Interview = require("../../model/Interview/Interview");

const getInterviewInProgress = async (req, res) => {
  try {
    const interviewsInProgress = await Interview.countDocuments({
      status: "Scheduled",
    });
    res
      .status(200)
      .json({ message: "Interviews in progress", count: interviewsInProgress });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: "Something went wrong" });
  }
};

const getConfirmedApplicants = async (req, res) => {
  try {
    const confirmedApplicants = await applicantModel.countDocuments({
      status: "shortlisted",
    });
    res
      .status(200)
      .json({ message: "Confirmed applicants", count: confirmedApplicants });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error: "Something went wrong" });
  }
};

// const getProjectDesignationStats = async (req, res) => {
//   try {
//     // Get all projects with their names
//     const projects = await mongoose
//       .model("Project")
//       .find({})
//       .select("_id name projectName")
//       .lean();

//     // Then get all designations
//     const designations = await mongoose
//       .model("Designation")
//       .find({})
//       .select("_id title")
//       .lean();

//     // Create a map of designation IDs to titles
//     const designationMap = new Map(
//       designations.map((des) => [des._id.toString(), des.title])
//     );

//     // Initialize result with all projects first
//     const result = projects.map((project) => ({
//       project: project.projectName || project.name || "Unnamed Project",
//       designation: {},
//     }));

//     // Create a map of project IDs to their index in the result array
//     const projectIndexMap = new Map(
//       projects.map((proj, index) => [proj._id.toString(), index])
//     );

//     // Get all working employees with their project and designation
//     const employees = await Employee.aggregate([
//       {
//         $match: {
//           status: "working",
//           project: { $exists: true, $ne: null }, // Only include employees with a project
//         },
//       },
//       {
//         $lookup: {
//           from: "projects",
//           localField: "project",
//           foreignField: "_id",
//           as: "project",
//         },
//       },
//       { $unwind: "$project" },
//       {
//         $project: {
//           projectId: { $toString: "$project._id" },
//           projectName: "$project.projectName",
//           designation: 1,
//         },
//       },
//     ]);

//     // Process each employee to count designations per project
//     employees.forEach((emp) => {
//       if (!emp.projectId) return;

//       const projectIndex = projectIndexMap.get(emp.projectId);
//       if (projectIndex === undefined) return; // Skip if project not found in our initial list

//       const project = result[projectIndex];

//       // Get designation name
//       let designationName = "Not Specified";
//       if (emp.designation) {
//         const desigId = emp.designation.toString();
//         designationName = designationMap.get(desigId) || "Not Specified";
//       }

//       // Initialize or increment count for this designation
//       if (!project.designation[designationName]) {
//         project.designation[designationName] = 0;
//       }
//       project.designation[designationName]++;
//     });

//     res.status(200).json({
//       message: "Project-wise designation statistics",
//       data: result,
//     });
//   } catch (error) {
//     Logger.printError(error, req);
//     res.status(500).json({
//       error: "Something went wrong",
//       message: error.message,
//     });
//   }
// };
// const getProjectDesignationStats = async (req, res) => {
//   try {
//     // Get all projects with their names
//     const projects = await mongoose
//       .model("Project")
//       .find({})
//       .select("_id name projectName")
//       .lean();

//     // Then get all designations
//     const designations = await mongoose
//       .model("Designation")
//       .find({})
//       .select("_id title")
//       .lean();

//     // Create a map of designation IDs to titles
//     const designationMap = new Map(
//       designations.map((des) => [des._id.toString(), des.title])
//     );

//     // Initialize result with all projects first
//     const result = projects.map((project) => ({
//       project: project.projectName || project.name || "Unnamed Project",
//       designation: {},
//     }));

//     // Create a map of project IDs to their index in the result array
//     const projectIndexMap = new Map(
//       projects.map((proj, index) => [proj._id.toString(), index])
//     );

//     // Get all working employees with their project and designation
//     const employees = await Employee.aggregate([
//       {
//         $match: {
//           status: "working",
//           project: { $exists: true, $ne: null }, // Only include employees with a project
//         },
//       },
//       {
//         $lookup: {
//           from: "projects",
//           localField: "project",
//           foreignField: "_id",
//           as: "project",
//         },
//       },
//       { $unwind: "$project" },
//       {
//         $project: {
//           projectId: { $toString: "$project._id" },
//           projectName: "$project.projectName",
//           designation: 1,
//         },
//       },
//     ]);

//     // Process each employee to count designations per project
//     employees.forEach((emp) => {
//       if (!emp.projectId) return;

//       const projectIndex = projectIndexMap.get(emp.projectId);
//       if (projectIndex === undefined) return; // Skip if project not found in our initial list

//       const project = result[projectIndex];

//       // Get designation name
//       let designationName = "Not Specified";
//       if (emp.designation) {
//         const desigId = emp.designation.toString();
//         designationName = designationMap.get(desigId) || "Not Specified";
//       }

//       // Initialize or increment count for this designation
//       if (!project.designation[designationName]) {
//         project.designation[designationName] = 0;
//       }
//       project.designation[designationName]++;
//     });

//     res.status(200).json({
//       message: "Project-wise designation statistics",
//       data: result,
//     });
//   } catch (error) {
//     Logger.printError(error, req);
//     res.status(500).json({
//       error: "Something went wrong",
//       message: error.message,
//     });
//   }
// };
const getProjectDesignationStats = async (req, res) => {
  try {
    // Get all designations and create a lookup map
    const designations = await mongoose
      .model("Designation")
      .find({})
      .select("_id title")
      .lean();

    const designationMap = new Map(
      designations.map((des) => [des._id.toString(), des.title])
    );

    // Aggregate employees with their current project assignment (if any),
    // department, and designation info
    const stats = await Employee.aggregate([
      // Only include working employees
      { $match: { status: "working" } },

      // Lookup current project assignment (isCurrent: true), pick the latest by effectiveDate
      {
        $lookup: {
          from: "projectassignments",
          let: { empId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$employee", "$$empId"] },
                    { $eq: ["$isCurrent", true] },
                  ],
                },
              },
            },
            { $sort: { effectiveDate: -1 } },
            { $limit: 1 },
          ],
          as: "currentAssignment",
        },
      },
      {
        $unwind: {
          path: "$currentAssignment",
          preserveNullAndEmptyArrays: true,
        },
      },

      // Determine the effective projectId (prefer assignment.project over employee.project)
      {
        $set: {
          effectiveProjectId: {
            $ifNull: ["$currentAssignment.project", "$project"],
          },
          assignmentProjectName: "$currentAssignment.projectName",
        },
      },

      // Lookup project by effectiveProjectId
      {
        $lookup: {
          from: "projects",
          localField: "effectiveProjectId",
          foreignField: "_id",
          as: "projectDoc",
        },
      },
      {
        $unwind: {
          path: "$projectDoc",
          preserveNullAndEmptyArrays: true,
        },
      },

      // Lookup department information
      {
        $lookup: {
          from: "departments",
          localField: "department",
          foreignField: "_id",
          as: "departmentInfo",
        },
      },
      {
        $unwind: {
          path: "$departmentInfo",
          preserveNullAndEmptyArrays: true,
        },
      },

      // Add computed fields for cleaner grouping
      {
        $addFields: {
          projectName: {
            $ifNull: [
              "$assignmentProjectName",
              {
                $ifNull: [
                  "$projectDoc.projectName",
                  { $ifNull: ["$projectDoc.name", "Not Assigned"] },
                ],
              },
            ],
          },
          departmentName: {
            $ifNull: ["$departmentInfo.departmentName", "Not Assigned"],
          },
          designationId: { $ifNull: ["$designation", null] },
        },
      },

      // Group by the combination of project, department, and designation
      {
        $group: {
          _id: {
            project: "$projectName",
            department: "$departmentName",
            designation: "$designationId",
          },
          count: { $sum: 1 },
        },
      },

      // Sort for consistent output
      {
        $sort: {
          "_id.project": 1,
          "_id.department": 1,
          "_id.designation": 1,
        },
      },
    ]);

    // Format the data with proper designation names
    const combined = stats.map((item) => {
      let designationName = "Not Specified";
      if (item._id.designation) {
        const designationId = item._id.designation.toString();
        designationName = designationMap.get(designationId) || "Not Specified";
      }

      return {
        project: item._id.project,
        department: item._id.department,
        designation: designationName,
        count: item.count,
      };
    });

    // Deduplicate safety (shouldn't be needed but kept for resilience)
    const uniqueCombined = Array.from(
      combined
        .reduce((acc, cur) => {
          const key = `${cur.project}-${cur.department}-${cur.designation}`;
          if (!acc.has(key)) acc.set(key, { ...cur });
          else acc.get(key).count += cur.count;
          return acc;
        }, new Map())
        .values()
    );

    // Build graph-friendly aggregations
    // 1) By Project: for each project, aggregate counts by designation (across all departments)
    const byProjectMap = new Map();
    uniqueCombined.forEach(({ project, designation, count }) => {
      if (!byProjectMap.has(project))
        byProjectMap.set(project, { project, designations: {} });
      byProjectMap.get(project).designations[designation] =
        (byProjectMap.get(project).designations[designation] || 0) + count;
    });
    const byProject = Array.from(byProjectMap.values());

    // 2) By Department: for each department, aggregate counts by designation (across all projects)
    const byDepartmentMap = new Map();
    uniqueCombined.forEach(({ department, designation, count }) => {
      if (!byDepartmentMap.has(department))
        byDepartmentMap.set(department, { department, designations: {} });
      byDepartmentMap.get(department).designations[designation] =
        (byDepartmentMap.get(department).designations[designation] || 0) +
        count;
    });
    const byDepartment = Array.from(byDepartmentMap.values());

    res.status(200).json({
      message:
        "Project-Department-Designation statistics retrieved successfully",
      data: {
        combined: uniqueCombined,
        byProject,
        byDepartment,
      },
      totalRecords: uniqueCombined.length,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({
      error: "Failed to retrieve project designation statistics",
      message: error.message,
    });
  }
};

module.exports = {
  getDashboardData,
  getEmployeeAttendanceCount,
  getGenderRatio,
  getCountByDesignation,
  getWorkingFormat,
  getEmployeeCountByProjectDept,
  getRecruitmentProgress,
  getInterviewInProgress,
  getConfirmedApplicants,
  getProjectDesignationStats,
};
