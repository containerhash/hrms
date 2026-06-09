const { default: mongoose } = require("mongoose");
const leaveTypeRepository = require("../../model/Leave/leaveType");
const { ObjectId } = require("mongodb");
const LeaveBalanceService = require("./leaveBalanceService");
const { Employee } = require("../../model/Employee/Employee");
const {
  calculateRemainingMonthsInYear,
  calculatePropertionateLeave,
} = require("../../Utils/dateUtils");
const leaveRepository = require("../../model/Leave/leaves");
const {
  total_allowed_leave_for_this_months,
  propertinateBalanceOfThisYear,
} = require("../../Utils/leave.utils");
const { getCurrentBSYear, getNepaliYearStartAndEndDates, nepaliMonthDays } = require("../../Utils/dateUtils");

class leaveConfigureService {
  constructor() { }
  async AddLeaveType(leaveTypeModel) {
    try {
      const leaveType = await leaveTypeRepository.create(leaveTypeModel);
      return {
        success: true,
        message: "Leave Type created successfully",
        leaveType,
      };
    } catch (error) {
      throw new Error(error);
    }
  }

  async GetLeaveTypes() {
    try {
      const leaveTypes = await leaveTypeRepository
        .find({ isDeleted: false, isActive: true })
        .sort({ createdAt: -1 });

      return {
        success: true,
        message: "Leave Type fetched successfully",
        leaveTypes,
      };
    } catch (error) {
      throw new Error(error);
    }
  }

  async GetLeaveTypeById(leaveTypeId) {
    try {
      const leaveTypes = await leaveTypeRepository.findById(leaveTypeId);

      if (!leaveTypes) {
        return {
          success: false,
          message: "Leave Type By Id not found",
        };
      }

      return {
        success: true,
        message: "Leave Type By Id fetched successfully",
        leaveTypes,
      };
    } catch (error) {
      throw new Error(error);
    }
  }

  async UpdateLeaveTypeById(leaveTypeId, leaveTypeModel) {
    try {
      const leaveTypes = await leaveTypeRepository.findByIdAndUpdate(
        leaveTypeId,
        leaveTypeModel,
        { new: true }
      );

      if (!leaveTypes) {
        return {
          success: false,
          message: "Leave Type By Id not found",
        };
      }

      return {
        success: true,
        message: "Leave Type Updated successfully",
        leaveTypes,
      };
    } catch (error) {
      throw new Error(error);
    }
  }
  async DeleteLeaveTypeById(leaveTypeId) {
    try {
      const leaveType = await leaveTypeRepository.findById(leaveTypeId);
      const hasEmployeeAssigned = leaveType?.applicableTo?.length > 0;
      const hasAlreadyDeleted = leaveType?.isDeleted;

      if (hasEmployeeAssigned) {
        return {
          success: false,
          message: "Leave Type is Assigned - Cannot delete",
        };
      }

      if (hasAlreadyDeleted) {
        return {
          success: false,
          message: "Leave Type already deleted",
        };
      }

      const leaveTypes = await leaveTypeRepository.findByIdAndUpdate(
        leaveTypeId,
        { isDeleted: true }
      );

      if (!leaveTypes) {
        return {
          success: false,
          message: "Leave Type By Id not found",
        };
      }

      return {
        success: true,
        message: "Leave Type deleted successfully",
        leaveTypes,
      };
    } catch (error) {
      throw new Error(error);
    }
  }
  async AssignEmployeeByLeaveTypeId(leaveTypeId, leaveTypeModel) {
    let propertinateLeave;

    try {
      let { employeeIds, effectiveDate } = leaveTypeModel;

      const { ensureEnglishDate } = require("../../Utils/dateUtils");
      effectiveDate = ensureEnglishDate(effectiveDate);

      const dbLeave = await leaveTypeRepository.findById(
        mongoose.Types.ObjectId(leaveTypeId)
      );

      if (!dbLeave) {
        return {
          success: false,
          message: "Leave Type By Id not found",
        };
      }

      if (dbLeave.proportionate) {
        const remainingMonths = calculateRemainingMonthsInYear(effectiveDate);
        propertinateLeave = calculatePropertionateLeave(
          remainingMonths,
          dbLeave.leaveUnit
        );
      }

      const approvedEmployees = employeeIds.filter(
        (id) =>
          !dbLeave.applicableTo.some((item) =>
            item.employeeId.equals(mongoose.Types.ObjectId(id))
          )
      );

      if (approvedEmployees.length === 0) {
        return {
          success: false,
          message: "Duplicate Employee found - cannot be re-assigned",
        };
      }

      const applicableToData = approvedEmployees.map((id) => ({
        employeeId: id,
        effectiveDate: effectiveDate,
        allowedLeave: propertinateLeave ? propertinateLeave : dbLeave.leaveUnit,
        remainingLeave: propertinateLeave
          ? propertinateLeave
          : dbLeave.leaveUnit,
      }));

      const leaveTypes = await leaveTypeRepository.findByIdAndUpdate(
        mongoose.Types.ObjectId(leaveTypeId),
        {
          $addToSet: {
            applicableTo: {
              $each: applicableToData,
            },
          },
        },
        { new: true }
      );

      return {
        success: true,
        message: "Employee assigned to leave type successfully",
        leaveTypes,
      };
    } catch (error) {
      throw new Error(error);
    }
  }
  async RemoveEmployeeByLeaveTypeId(leaveTypeId, employeeId) {
    try {
      const leaveType = await leaveTypeRepository.findById(
        mongoose.Types.ObjectId(leaveTypeId)
      );

      if (!leaveType) {
        return {
          success: false,
          message: "Leave Type By Id not found",
        };
      }

      // Remove the specified employeeId from applicableTo
      leaveType.applicableTo = leaveType.applicableTo.filter(
        (assignLeave) =>
          !assignLeave.employeeId.equals(mongoose.Types.ObjectId(employeeId))
      );

      const updatedLeaveType = await leaveType.save();

      return {
        success: true,
        message: "Employee removed from leave type successfully",
        leaveTypes: updatedLeaveType,
      };
    } catch (error) {
      throw new Error(error);
    }
  }

  async GetApplicableUserByLeaveTypeId(leaveTypeId) {
    try {
      const leaveType = await leaveTypeRepository
        .findById(mongoose.Types.ObjectId(leaveTypeId))
        .select(
          "applicableTo name _id leaveUnit maximumUnitAllowed proportionate accumulated unit"
        )
        .populate({
          path: "applicableTo.employeeId",
          select: "_id employeeName employeeNumber status",
          match: { status: "working" },
        });

      if (!leaveType) {
        return {
          success: false,
          message: "Leave Type By Id not found",
        };
      }
      leaveType.applicableTo = leaveType.applicableTo.filter(
        (applicable) => applicable.employeeId
      );

      return {
        success: true,
        message: "Employee applicable to leave type fetched successfully",
        leaveType,
      };
    } catch (error) {
      throw new Error(error);
    }
  }
  async GetNotApplicableUserByLeaveTypeId(leaveTypeId) {
    try {
      const leaveType = await leaveTypeRepository
        .findById(mongoose.Types.ObjectId(leaveTypeId))
        .select("applicableTo");

      if (!leaveType) {
        return {
          success: false,
          message: "Leave Type By Id not found",
        };
      }

      // Get all employeeIds present in applicableTo
      const employeeIds = leaveType.applicableTo.map(
        (assignLeave) => assignLeave.employeeId
      );

      // Find all employees who are not present in the employeeIds array
      const employees = await Employee.find({
        _id: { $nin: employeeIds },
        status: "working",
      }).select("_id employeeName");

      return {
        success: true,
        message: "Employees not applicable for the leave type found",
        employees,
      };
    } catch (error) {
      throw new Error(error);
    }
  }

  async UpdateAllowedLeaveById(leaveTypeId, leaveTypeModel) {
    try {
      const { employeeId, allowedLeaveData } = leaveTypeModel;

      const checkLeaveType = await leaveTypeRepository
        .aggregate([
          {
            $match: {
              _id: new ObjectId(leaveTypeId),
              "applicableTo.employeeId": new ObjectId(employeeId),
            },
          },
          {
            $addFields: {
              applicableTo: {
                $filter: {
                  input: "$applicableTo",
                  as: "applicable",
                  cond: {
                    $eq: ["$$applicable.employeeId", new ObjectId(employeeId)],
                  },
                },
              },
            },
          },
        ])
        .exec();

      if (!checkLeaveType) {
        return {
          success: false,
          message: "Applied LeaveType  not found",
        };
      }
      const AllowedLeave = checkLeaveType[0].applicableTo[0].allowedLeave;

      if (
        Number(allowedLeaveData) > Number(checkLeaveType[0].maximumUnitAllowed)
      ) {
        return {
          success: false,
          message: "Allowed Leave cannot exceed the maximum unit allowed",
        };
      }
      let remaining = checkLeaveType[0].applicableTo[0].remainingLeave;
      let updatedbalance = 0;
      if (allowedLeaveData > AllowedLeave) {
        updatedbalance = allowedLeaveData - AllowedLeave;
        remaining = remaining + updatedbalance;
      } else {
        updatedbalance = AllowedLeave - allowedLeaveData;
        remaining = remaining - updatedbalance;
      }

      const queryCriteria = {
        _id: mongoose.Types.ObjectId(leaveTypeId),
        "applicableTo.employeeId": mongoose.Types.ObjectId(employeeId),
      };

      const updateOperation = {
        $set: {
          "applicableTo.$.allowedLeave": Number(allowedLeaveData),
          "applicableTo.$.remainingLeave": remaining,
        },
      };

      const options = {
        new: true,
      };

      const updatedLeaveType = await leaveTypeRepository.findOneAndUpdate(
        queryCriteria,
        updateOperation,
        options
      );

      if (!updatedLeaveType) {
        return {
          success: false,
          message: "No matching document found to update",
        };
      }

      // Sync allocation change to LeaveBalance SSOT
      setImmediate(async () => {
        try {
          await LeaveBalanceService.updateAllocation(employeeId, leaveTypeId, Number(allowedLeaveData), new Date());
        } catch (err) {
          console.error("[leaveConfigureService] LeaveBalance allocation sync failed:", err);
        }
      });

      return {
        success: true,
        message: "Allowed Leave updated successfully",
        updatedLeaveType,
      };
    } catch (error) {
      throw new Error(error);
    }
  }

  async GetAllEmpBalanceSummary() {
    try {
      const pipeline = [
        {
          $unwind: "$applicableTo",
        },
        {
          $lookup: {
            from: "employees",
            localField: "applicableTo.employeeId",
            foreignField: "_id",
            as: "employee_info",
          },
        },
        {
          $addFields: {
            employee_info: {
              $arrayElemAt: ["$employee_info", 0],
            },
          },
        },
        {
          $match: {
            "employee_info.status": { $in: ["working", "resigned", "pending"] },
          },
        },
        {
          $lookup: {
            from: "leaves",
            let: {
              currentLeaveType_id: "$_id",
              employeeId: "$applicableTo.employeeId",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ["approved", "$status"] },
                      { $eq: ["$leaveTypeId", "$$currentLeaveType_id"] },
                      { $eq: ["$employeeId", "$$employeeId"] },
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "employees",
                  localField: "requestedTo",
                  foreignField: "_id",
                  as: "requestedTo_info",
                },
              },
              {
                $lookup: {
                  from: "employees",
                  localField: "validatedBy",
                  foreignField: "_id",
                  as: "validatedBy_info",
                },
              },
              {
                $addFields: {
                  requestedTo: {
                    $arrayElemAt: ["$requestedTo_info.employeeName", 0],
                  },
                  validatedBy: {
                    $arrayElemAt: ["$validatedBy_info.employeeName", 0],
                  },
                },
              },
              {
                $unset: ["requestedTo_info", "validatedBy_info"],
              },
            ],
            as: "leave_info",
          },
        },
        {
          $lookup: {
            from: "designations",
            localField: "employee_info.designation",
            foreignField: "_id",
            as: "designation_info",
          },
        },
        {
          $lookup: {
            from: "departments",
            localField: "employee_info.department",
            foreignField: "_id",
            as: "department_info",
          },
        },
        {
          $lookup: {
            from: "projects",
            localField: "employee_info.project",
            foreignField: "_id",
            as: "project_info",
          },
        },
        {
          $addFields: {
            employeeId: "$applicableTo.employeeId",
            totalAllowedLeave: "$applicableTo.allowedLeave",
            totalRemainingLeave: "$applicableTo.remainingLeave",
            effectiveDate: "$applicableTo.effectiveDate",
            leaveUnit: "$leaveUnit",
            remainingLeave: "$applicableTo.remainingLeave",
            employeeName: "$employee_info.employeeName",
            employeeNumber: "$employee_info.employeeNumber",
            department: {
              $arrayElemAt: ["$department_info.departmentName", 0],
            },
            designation: {
              $arrayElemAt: ["$designation_info.title", 0],
            },
            project: {
              $arrayElemAt: ["$project_info.name", 0],
            },
            status: "$employee_info.status",
          },
        },
        {
          $group: {
            _id: "$employeeId",
            employeeName: {
              $first: "$employeeName",
            },
            employeeNumber: {
              $first: "$employeeNumber",
            },
            department: {
              $first: "$department",
            },
            designation: {
              $first: "$designation",
            },
            project: {
              $first: "$project",
            },
            status: {
              $first: "$status",
            },
            leaveTypes: {
              $push: {
                leaveName: "$name",
                effectiveDate: "$effectiveDate",
                leaveUnit: "$leaveUnit",
                remainingLeave: "$remainingLeave",
                totalAllowedLeave: "$totalAllowedLeave",
                totalRemainingLeave: "$totalRemainingLeave",
                proportionate: "$proportionate",
                totalLeaveTaken: {
                  $subtract: ["$totalAllowedLeave", "$totalRemainingLeave"],
                },
                leaveDetails: "$leave_info",
              },
            },
          },
        },
      ];

      const leavedata = await leaveTypeRepository.aggregate(pipeline);

      // Enrich with SSOT data from LeaveBalance collection
      const LeaveBalance = require("../../model/Leave/leaveBalance");
      const { getCurrentBSYear } = require("../../Utils/dateUtils");
      const currentBSYear = getCurrentBSYear();
      const allSSOTBalances = await LeaveBalance.find({ year: currentBSYear }).lean();

      // Create a lookup map: employeeId_leaveType -> ssot record
      const ssotMap = {};
      for (const b of allSSOTBalances) {
        ssotMap[`${b.employeeId}_${b.leaveType}`] = b;
      }

      const updateddata = leavedata.map(({ leaveTypes, ...rest }) => {
        const updatedLeaveTypes = leaveTypes.map((options) => {
          const typeKey = options.leaveName?.toLowerCase().includes("annual") ? "annual" :
            options.leaveName?.toLowerCase().includes("sick") ? "sick" : null;
          const ssot = typeKey ? ssotMap[`${rest._id}_${typeKey}`] : null;

          // When SSOT data is available, override stale applicableTo values
          const ssotTotalAllowed = ssot ? (ssot.openingBalance + ssot.allocationTotal) : options.totalAllowedLeave;
          const ssotRemaining = ssot ? ssot.remainingTotal : options.totalRemainingLeave;
          const ssotUsed = ssot ? ssot.usedTotal : options.totalLeaveTaken;

          return {
            ...options,
            // Override stale fields with SSOT values
            totalAllowedLeave: ssotTotalAllowed,
            totalRemainingLeave: ssotRemaining,
            remainingLeave: ssotRemaining,
            totalLeaveTaken: ssotUsed,
            total_allowed_leave_for_this_months:
              (options.proportionate === true && options.effectiveDate)
                ? total_allowed_leave_for_this_months(
                  options.effectiveDate,
                  options.leaveUnit,
                  ssotRemaining
                )
                : ssotRemaining,
            leaveBalance: ssot ? {
              openingBalance: ssot.openingBalance,
              allocationTotal: ssot.allocationTotal,
              usedTotal: ssot.usedTotal,
              remainingTotal: ssot.remainingTotal,
              excessEarned: ssot.excessEarned,
              year: ssot.year
            } : null,
          };
        });

        return {
          ...rest,
          leaveTypes: updatedLeaveTypes,
        };
      });

      return {
        success: true,
        message: "Employee Leave Balance Summary fetched successfully",
        data: updateddata,
      };
    } catch (error) {
      throw new Error(error);
    }
  }

  async GetEmpBalanceSummaryById(employeeIdobject) {
    try {
      if (!employeeIdobject || employeeIdobject === "undefined" || employeeIdobject === "null") {
        throw new Error("Employee ID is required");
      }
      const employeeId = mongoose.Types.ObjectId(employeeIdobject);
      const pipeline = [
        {
          $unwind: "$applicableTo",
        },
        {
          $match: {
            "applicableTo.employeeId": employeeId,
          },
        },
        {
          $lookup: {
            from: "employees",
            localField: "applicableTo.employeeId",
            foreignField: "_id",
            as: "employee_info",
          },
        },
        {
          $addFields: {
            employee_info: {
              $arrayElemAt: ["$employee_info", 0],
            },
          },
        },
        {
          $lookup: {
            from: "leaves",
            let: {
              currentLeaveType_id: "$_id",
              employeeId: "$applicableTo.employeeId",
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ["approved", "$status"] },
                      { $eq: ["$leaveTypeId", "$$currentLeaveType_id"] },
                      { $eq: ["$employeeId", "$$employeeId"] },
                    ],
                  },
                },
              },
              {
                $lookup: {
                  from: "employees",
                  localField: "requestedTo",
                  foreignField: "_id",
                  as: "requestedTo_info",
                },
              },
              {
                $lookup: {
                  from: "employees",
                  localField: "validatedBy",
                  foreignField: "_id",
                  as: "validatedBy_info",
                },
              },
              {
                $addFields: {
                  requestedTo: {
                    $arrayElemAt: ["$requestedTo_info.employeeName", 0],
                  },
                  validatedBy: {
                    $arrayElemAt: ["$validatedBy_info.employeeName", 0],
                  },
                },
              },
              {
                $unset: ["requestedTo_info", "validatedBy_info"],
              },
            ],
            as: "leave_info",
          },
        },
        {
          $addFields: {
            employeeId: "$applicableTo.employeeId",
            employeeName: "$employee_info.employeeName",
            employeeNumber: "$employee_info.employeeNumber",
            leaveInfo: {
              leaveId: "$_id",
              leaveName: "$name",
              isProportionate: { $ifNull: ["$proportionate", false] },
              leaveUnit: { $ifNull: ["$leaveUnit", 0] },
              totalAllowedLeave: "$applicableTo.allowedLeave",
              totalRemaingLeave: "$applicableTo.remainingLeave",
              effectiveDate: "$applicableTo.effectiveDate",
              totalLeaveTaken: {
                $subtract: [
                  "$applicableTo.allowedLeave",
                  "$applicableTo.remainingLeave",
                ],
              },
            },
          },
        },
        {
          $group: {
            _id: "$employeeId",
            employeeName: { $first: "$employeeName" },
            employeeNumber: { $first: "$employeeNumber" },
            leaveTypes: { $push: "$leaveInfo" },
          },
        },
      ];

      let result = await leaveTypeRepository.aggregate(pipeline).exec();

      // Process the result to add pro-rated information and clean up response
      if (result.length > 0) {
        const { calculateRemainingMonthsInYear } = require("../../Utils/dateUtils");
        const { total_allowed_leave_for_this_months, propertinateBalanceOfThisYear } = require("../../Utils/leave.utils");

        result[0].leaveTypes = result[0].leaveTypes.map((leaveType) => {
          // Initialize base response object
          const response = {
            leaveId: leaveType.leaveId,
            leaveName: leaveType.leaveName,
            isProportionate: leaveType.isProportionate || false,
            totalAllowedLeave: leaveType.totalAllowedLeave,
            totalRemaingLeave: leaveType.totalRemaingLeave,
            totalLeaveTaken: leaveType.totalLeaveTaken,
            proRatedInfo: { isProRated: false },
          };

          // Only process if it's a proportionate leave type and has an effective date
          if (response.isProportionate && leaveType.effectiveDate) {
            try {
              const monthsRemaining = calculateRemainingMonthsInYear(
                leaveType.effectiveDate
              );
              const proRatedLeave = parseFloat(
                propertinateBalanceOfThisYear(
                  leaveType.effectiveDate,
                  leaveType.leaveUnit
                )
              );
              const availableProRated = total_allowed_leave_for_this_months(
                leaveType.effectiveDate,
                leaveType.leaveUnit,
                leaveType.totalRemaingLeave
              );

              response.proRatedInfo = {
                isProRated: true,
                proRatedLeave,
                availableProRated,
                effectiveDate: leaveType.effectiveDate,
                monthsRemaining: monthsRemaining || 0,
                leaveUnit: leaveType.leaveUnit,
              };
            } catch (error) {
              console.error(`Error calculating pro-rated leave for ${result[0].employeeName}:`, error);
              response.proRatedInfo = { isProRated: false, error: "Calculation failed" };
            }
          }

          return response;
        });
      }

      // Enrich response with SSOT data from LeaveBalance collection
      const LeaveBalance = require("../../model/Leave/leaveBalance");
      const { getCurrentBSYear } = require("../../Utils/dateUtils");
      const currentBSYear = getCurrentBSYear();

      if (result.length > 0) {
        const ssotBalances = await LeaveBalance.find({
          employeeId: employeeId,
          year: currentBSYear
        }).lean();

        result[0].leaveTypes = result[0].leaveTypes.map((leaveType) => {
          // Find matching SSOT record
          const typeKey = leaveType.leaveName?.toLowerCase().includes("annual") ? "annual" :
            leaveType.leaveName?.toLowerCase().includes("sick") ? "sick" : null;
          const ssot = typeKey ? ssotBalances.find(b => b.leaveType === typeKey) : null;

          return {
            ...leaveType,
            // Override stale fields with SSOT values
            totalAllowedLeave: ssot ? (ssot.openingBalance + ssot.allocationTotal) : leaveType.totalAllowedLeave,
            totalRemaingLeave: ssot ? ssot.remainingTotal : leaveType.totalRemaingLeave,
            totalLeaveTaken: ssot ? ssot.usedTotal : leaveType.totalLeaveTaken,
            leaveBalance: ssot ? {
              openingBalance: ssot.openingBalance,
              allocationTotal: ssot.allocationTotal,
              usedTotal: ssot.usedTotal,
              remainingTotal: ssot.remainingTotal,
              excessEarned: ssot.excessEarned,
              year: ssot.year
            } : null,
          };
        });
      }

      return {
        success: true,
        message: "Employee Leave Balance Summary fetched successfully",
        data: result[0] || { leaveTypes: [] },
      };
    } catch (error) {
      throw new Error(error.message);
    }
  }

  async GetLeaveHistoryByEmpId(
    employeeId,
    leavetypeId,
    fromDate,
    toDate
    // page,
    // limit
  ) {
    // Validate employee ID
    if (!employeeId) {
      throw new Error("Employee ID is required");
    }

    // Find employee
    const employee = await Employee.findById(employeeId)
      .populate("department", "departmentName")
      .populate("project", "name")
      .select("employeeNumber employeeName dateOfJoining department project status");

    if (!employee) {
      throw new Error("Employee not found");
    }

    const { employeeName, employeeNumber, department, status } = employee;

    // const currentPage = Math.max(parseInt(page, 10), 1);
    // const skip = (currentPage - 1) * limit;
    let query = [
      {
        $match: {
          employeeId: mongoose.Types.ObjectId(employeeId),
          status: "approved",
        },
      },
      {
        $lookup: {
          from: "employees",
          localField: "employeeId",
          foreignField: "_id",
          as: "appliedBy_info",
        },
      },
      {
        $lookup: {
          from: "employees",
          localField: "requestedTo",
          foreignField: "_id",
          as: "requestedTo_info",
        },
      },
      {
        $lookup: {
          from: "employees",
          localField: "validatedBy",
          foreignField: "_id",
          as: "validatedBy_info",
        },
      },
      {
        $lookup: {
          from: "leavetypes",
          let: { leaveTypeId: "$leaveTypeId", employeeId: "$employeeId" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$_id", "$$leaveTypeId"] },
                    {
                      $in: [
                        mongoose.Types.ObjectId(employeeId),
                        "$applicableTo.employeeId",
                      ],
                    },
                  ],
                },
              },
            },
            {
              $addFields: {
                applicableTo: {
                  $filter: {
                    input: "$applicableTo",
                    as: "applicable",
                    cond: {
                      $eq: ["$$applicable.employeeId", "$$employeeId"],
                    },
                  },
                },
              },
            },
          ],
          as: "matchingLeaveTypes",
        },
      },

      {
        $addFields: {
          employeeName: { $arrayElemAt: ["$appliedBy_info.employeeName", 0] },
          leavetype: { $arrayElemAt: ["$matchingLeaveTypes.name", 0] },
          leaveTypeId: "$leaveTypeId",
          totalLeaveDays: "$totalLeaveDays",
          reason: "$reason",
          startDate: "$startDate",
          endDate: "$endDate",
          requestedDate: "$requestedDate",
          note: { $ifNull: ["$note", ""] },
          validatedBy: { $arrayElemAt: ["$validatedBy_info.employeeName", 0] },
          requestedTo: { $arrayElemAt: ["$requestedTo_info.employeeName", 0] },
        },
      },
      {
        $unset: [
          "requestedTo_info",
          "validatedBy_info",
          "appliedBy_info",
          "matchingLeaveTypes",
        ],
      },
      {
        $sort: {
          startDate: -1,
        },
      },
      // {
      //   $skip: skip,
      // },
      // {
      //   $limit: parseInt(limit),
      // },
    ];

    // Determine date filter for summary and logs
    let dateFilter = {};
    if (!fromDate && !toDate) {
      const currentBSYear = getCurrentBSYear();
      const { startDate: bsYearStart, endDate: bsYearEnd } = getNepaliYearStartAndEndDates(currentBSYear, nepaliMonthDays);
      dateFilter = {
        $gte: bsYearStart,
        $lte: bsYearEnd,
      };
    } else if (fromDate) {
      const start = new Date(fromDate);
      const end = toDate ? new Date(toDate) : new Date(start.getFullYear() + 1, 0, 1);
      dateFilter = {
        $gte: start,
        $lte: end,
      };
    }

    if (dateFilter.$gte) {
      query[0].$match.startDate = dateFilter;
    }

    if (leavetypeId && leavetypeId !== "all") {
      query.splice(1, 0, {
        $match: {
          leaveTypeId: mongoose.Types.ObjectId(leavetypeId),
        },
      });
    }

    try {
      const leavedata = await leaveRepository.aggregate(query);

      const filteroptions = await leaveTypeRepository.aggregate([
        {
          $unwind: "$applicableTo",
        },
        {
          $match: {
            "applicableTo.employeeId": mongoose.Types.ObjectId(employeeId),
          },
        },
        {
          $lookup: {
            from: "employees",
            localField: "applicableTo.employeeId",
            foreignField: "_id",
            as: "employee_info",
          },
        },
        {
          $lookup: {
            from: "leaves",
            let: {
              leaveTypeId: "$_id",
              employeeId: "$applicableTo.employeeId"
            },
            pipeline: [
              {
                $match: {
                  $expr: {
                    $and: [
                      { $eq: ["$leaveTypeId", "$$leaveTypeId"] },
                      { $eq: ["$employeeId", "$$employeeId"] },
                      { $eq: ["$status", "approved"] },
                      ...(dateFilter.$gte ? [{ $gte: ["$startDate", dateFilter.$gte] }] : []),
                      ...(dateFilter.$lte ? [{ $lte: ["$startDate", dateFilter.$lte] }] : [])
                    ]
                  }
                }
              },
              {
                $group: {
                  _id: null,
                  totalTaken: { $sum: "$totalLeaveDays" }
                }
              }
            ],
            as: "leave_usage"
          }
        },
        {
          $addFields: {
            employee_Name: {
              $arrayElemAt: ["$employee_info.employeeName", 0],
            },
            employee_id: {
              $arrayElemAt: ["$employee_info.employeeNumber", 0],
            },
            balanceOfThisYear: "$leaveUnit",
            total_leave_taken: {
              $ifNull: [
                { $toDouble: { $arrayElemAt: ["$leave_usage.totalTaken", 0] } },
                0
              ]
            },
            available_days: {
              $subtract: [
                { $add: [{ $sum: "$applicableTo.previousYearAccumulatedLeave.days" }, "$leaveUnit"] },
                { $ifNull: [{ $toDouble: { $arrayElemAt: ["$leave_usage.totalTaken", 0] } }, 0] }
              ]
            },
            leaveTypeId: "$_id",
            allowedLeave: "$applicableTo.allowedLeave",

            leaveTypeName: "$name",
            effectiveDate: "$applicableTo.effectiveDate",
            leaveUnit: "$leaveUnit",
            remainingLeave: "$applicableTo.remainingLeave",
            previousYearAccumulatedLeave: {
              $sum: "$applicableTo.previousYearAccumulatedLeave.days",
            },
          },
        },
        {
          $project: {
            _id: 0,
            employee_Name: 1,
            employee_id: 1,
            balanceOfThisYear: 1,
            total_leave_taken: 1,
            available_days: 1,
            leaveTypeId: 1,
            leaveTypeName: 1,
            effectiveDate: 1,
            leaveUnit: 1,
            remainingLeave: 1,
            allowedLeave: 1,
            previousYearAccumulatedLeave: 1,
            proportionate: 1,
          },
        },
      ]);

      const LeaveBalance = require("../../model/Leave/leaveBalance");
      const { getCurrentBSYear } = require("../../Utils/dateUtils");
      const currentBSYear = getCurrentBSYear();
      // Fetch all LeaveBalance records for historical breakdown
      const allLeaveBalances = await LeaveBalance.find({
        employeeId: employeeId,
      }).lean();

      const ssotBalances = allLeaveBalances.filter(b => b.year === currentBSYear);

      const updatedFilterOptions = filteroptions.map((option) => {
        const typeKey = option.leaveTypeName?.toLowerCase().includes("annual") ? "annual" :
          option.leaveTypeName?.toLowerCase().includes("sick") ? "sick" : null;
        const ssot = typeKey ? ssotBalances.find(b => b.leaveType === typeKey) : null;

        const isProportionate = option.proportionate === true;

        if (ssot) {
          const NepaliDate = require("nepali-date-converter");
          const currentMonth = new NepaliDate().getMonth() + 1;
          let proportionalAccrued = ssot.allocationTotal;

          if (isProportionate) {
            const monthlyRate = typeKey === "annual" ? 1.5 : (typeKey === "sick" ? 1.0 : (ssot.allocationTotal / 12));
            proportionalAccrued = Math.min(ssot.allocationTotal, currentMonth * monthlyRate);
          }

          const usableBase = ssot.openingBalance > 0 ? ssot.openingBalance + proportionalAccrued : proportionalAccrued;
          const proportionalUsableThisMonth = Math.max(0, Math.min(ssot.remainingTotal, usableBase - ssot.usedTotal));

          const historical = typeKey ? allLeaveBalances.filter(b =>
            b.leaveType === typeKey &&
            b.year < currentBSYear
          ).sort((a, b) => b.year - a.year) : [];

          // If a date filter is active, we should use the filtered total_leave_taken
          // instead of the year-to-date ssot.usedTotal for consumption analytics.
          const usedForPeriod = (fromDate || toDate || (!fromDate && !toDate)) ? option.total_leave_taken : ssot.usedTotal;

          return {
            leaveTypeId: option.leaveTypeId,
            leaveTypeName: option.leaveTypeName,
            leaveBalance: {
              openingBalance: ssot.openingBalance,
              allocationTotal: ssot.allocationTotal,
              usedTotal: usedForPeriod,
              remainingTotal: ssot.remainingTotal,
              excessEarned: ssot.excessEarned,
              proportionalUsableThisMonth: proportionalUsableThisMonth,
              year: ssot.year,
              historical: historical.map(h => {
                const rule = typeKey === "annual" ? { cap: 90 } : (typeKey === "sick" ? { cap: 45 } : null);
                const cappedRemaining = rule ? Math.min(h.remainingTotal, rule.cap) : h.remainingTotal;
                // Priority: Use DB's excessEarned if it's set/positive, otherwise fallback to recalculation
                const excess = (h.excessEarned !== undefined && h.excessEarned > 0)
                  ? h.excessEarned
                  : (rule ? Math.max(0, h.remainingTotal - rule.cap) : 0);

                return {
                  year: h.year,
                  remainingTotal: h.remainingTotal,
                  cappedRemaining: (h.excessEarned !== undefined && h.excessEarned > 0) ? (h.remainingTotal - h.excessEarned) : cappedRemaining,
                  excessEarned: excess
                };
              })
            }
          };
        }

        return {
          leaveTypeId: option.leaveTypeId,
          leaveTypeName: option.leaveTypeName,
          total_leave_taken: option.total_leave_taken,
          available_days: option.available_days,
          allowedLeave: option.allowedLeave,
          totalallowedLeaveForthismonths: isProportionate
            ? option.available_days
            : option.remainingLeave,
        };
      });

      // Filter out leave types that have no balance and no usage in the selected period
      const activeFilterOptions = updatedFilterOptions.filter(option => {
        const hasBalance = (option.leaveBalance?.openingBalance || 0) > 0 || (option.leaveBalance?.allocationTotal || 0) > 0 || (option.allowedLeave || 0) > 0;
        const hasUsage = (option.leaveBalance?.usedTotal || 0) > 0 || (option.total_leave_taken || 0) > 0;
        return hasBalance || hasUsage;
      });

      return {
        success: true,
        message: "Leave History Fetched Successfull",
        employee: {
          employeeNumber,
          employeeName,
          joiningDate: employee?.dateOfJoining,
          department: employee?.department?.departmentName,
          project: employee?.project?.name,
          status: employee?.status
        },
        // currentPage: currentPage,
        // totalItems: leavedata.length,
        // itemsPerPage: limit,
        data: leavedata,
        filteroptions: activeFilterOptions,
      };
    } catch (error) {
      console.log(error);
      return {
        success: false,
        message: "Internal Server Error",
      };
    }
  }

  async GetEligibleLeaveTypesByEmpId(employeeId) {
    try {
      //find employe by id who is eligible for leave
      const employee = await Employee.findById(employeeId);
      if (!employee) {
        return {
          success: false,
          message: "Employee not found",
        };
      }

      const leaveTypes = await leaveTypeRepository
        .find({
          "applicableTo.employeeId": mongoose.Types.ObjectId(employeeId),
          isDeleted: false,
          isActive: true,
        })
        .select("name _id leaveUnit  proportionate accumulated unit ");

      return {
        success: true,
        message: "Eligible Leave Types fetched successfully",
        leaveTypes,
      };
    } catch (error) {
      throw new Error(error);
    }
  }
}

module.exports = { leaveConfigureService };
