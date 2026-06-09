const {
  ReviewCycle,
} = require("../../model/PerformanceManagement/ReviewCycle");
const { getCurrentBSYear } = require("../../Utils/dateUtils");


// Get current English year
function getCurrentYear() {
  return new Date().getFullYear();
}

// Auto-generate review cycles when review cycle settings are saved
exports.generateCyclesOnConfigSave = async (frequency, cycleStartDate) => {
  try {
    const currentYear = getCurrentYear();

    // Check if cycles already exist for current year and frequency
    const existingCycle = await ReviewCycle.findOne({
      year: currentYear,
      frequency: frequency,
    });

    if (!existingCycle) {
      // Use system user ID or create a default one
      const systemUserId = "000000000000000000000000"; // System user placeholder

      const reviewCycle = await ReviewCycle.generateCyclesForYear(
        currentYear,
        frequency,
        systemUserId,
        cycleStartDate
      );

      return reviewCycle;
    } else {
      return existingCycle;
    }
  } catch (error) {
    console.error("Error in generateCyclesOnConfigSave:", error);
    throw error;
  }
};

// Generate review cycles for current or specified year
exports.generateReviewCycles = async (req, res) => {
  try {
    const { frequency, year, cycleStartDate } = req.body;
    const userId = req.user?.id;

    if (
      !frequency ||
      !["Quarterly", "Biannual", "Annual"].includes(frequency)
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid frequency. Must be Quarterly, Biannual, or Annual",
      });
    }

    if (!cycleStartDate) {
      return res.status(400).json({
        success: false,
        message: "Cycle start date is required",
      });
    }

    const targetYear = year || getCurrentYear();

    // Check if cycles already exist for this year and frequency
    const existingCycle = await ReviewCycle.findOne({
      year: targetYear,
      frequency: frequency,
      isActive: true,
    });

    if (existingCycle) {
      return res.status(400).json({
        success: false,
        message: `Review cycles for ${targetYear} ${frequency} already exist`,
      });
    }

    const reviewCycle = await ReviewCycle.generateCyclesForYear(
      targetYear,
      frequency,
      userId,
      cycleStartDate
    );

    res.status(201).json({
      success: true,
      message: `Successfully generated ${frequency} review cycles for ${targetYear}`,
      data: reviewCycle,
    });
  } catch (error) {
    console.error("Error generating review cycles:", error);
    res.status(500).json({
      success: false,
      message: "Failed to generate review cycles",
      error: error.message,
    });
  }
};

// Get all review cycles
exports.getAllReviewCycles = async (req, res) => {
  try {
    const { year, frequency, isActive } = req.query;

    const filter = {};
    if (year) filter.year = parseInt(year);
    if (frequency) filter.frequency = frequency;
    if (isActive !== undefined) filter.isActive = isActive === "true";

    const cycles = await ReviewCycle.find(filter)
      .populate("createdBy", "userName email")
      .populate("updatedBy", "userName email")
      .sort({ year: -1, createdAt: -1 });

    res.status(200).json({
      success: true,
      data: cycles,
    });
  } catch (error) {
    console.error("Error fetching review cycles:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch review cycles",
      error: error.message,
    });
  }
};

// Get cycles for dropdown (for frontend select)
exports.getCyclesForDropdown = async (req, res) => {
  try {
    // Get current performance settings to determine frequency
    const PerformanceManagementSetting =
      require("../../model/PerformanceManagement/Settings/PerformanceManagementSetting").PerformanceManagementSetting;

    const settings = await PerformanceManagementSetting.findOne(
      {},
      { "general.reviewCycle.frequency": 1 }
    );
    const currentFrequency =
      settings?.general?.reviewCycle?.frequency || "Quarterly";

    // Get cycles filtered by current frequency - support both English and Nepali year ranges
    const cycles = await ReviewCycle.find({
      isActive: true,
      frequency: currentFrequency,
      year: { $gte: 2000, $lte: 2100 },
    })
      .select(
        "name frequency year cycles.name cycles.isActive cycles.isCompleted cycles.order cycles.startDate cycles.endDate cycles.deadline"
      )
      .sort({ year: -1, createdAt: -1 });

    const dropdownOptions = [];
    let currentCycleValue = null;

    // Get current date for determining current cycle
    const currentDate = new Date();

    // Deduplicate by year - take the latest document for each year
    const seenYears = new Set();
    const uniqueCycles = [];
    
    cycles.forEach(cycle => {
      if (!seenYears.has(cycle.year)) {
        uniqueCycles.push(cycle);
        seenYears.add(cycle.year);
      }
    });

    uniqueCycles.forEach((cycle) => {
      // First, try to find an explicitly active sub-cycle in this year's cycle
      const activeSubCycle = cycle.cycles.find(c => c.isActive);
      
      cycle.cycles.forEach((subCycle) => {
        const optionValue = `${cycle._id}_${subCycle.order}`;
        const start = new Date(subCycle.startDate);
        const end = new Date(subCycle.endDate);

        dropdownOptions.push({
          label: `${cycle.name} - ${subCycle.name}`,
          shortLabel: subCycle.name,
          value: optionValue,
          year: cycle.year,
          frequency: cycle.frequency,
          cycleName: subCycle.name,
          isActive: subCycle.isActive,
          isCompleted: subCycle.isCompleted,
          startDate: subCycle.startDate,
          endDate: subCycle.endDate,
          deadline: subCycle.deadline,
        });

        // Determine if this is the current cycle
        // Priority 1: Explicitly marked as active
        if (subCycle.isActive) {
          currentCycleValue = optionValue;
        }
        // Priority 2: Within date range (if no active cycle found yet)
        else if (!currentCycleValue && !activeSubCycle && currentDate >= start && currentDate <= end) {
          currentCycleValue = optionValue;
        }
      });
    });

    // If no current cycle found by active flag or date range, try to find the most recent completed or the next upcoming
    if (!currentCycleValue && dropdownOptions.length > 0) {
      const sortedByEndDate = [...dropdownOptions].sort(
        (a, b) => new Date(b.endDate).getTime() - new Date(a.endDate).getTime()
      );

      // Find the latest cycle that has ended
      for (const option of sortedByEndDate) {
        if (currentDate > new Date(option.endDate)) {
          currentCycleValue = option.value;
          break;
        }
      }

      // If still not found, use the first available one
      if (!currentCycleValue) {
        currentCycleValue = dropdownOptions[0].value;
      }
    }

    res.status(200).json({
      success: true,
      data: dropdownOptions,
      currentCycle: currentCycleValue,
    });
  } catch (error) {
    console.error("Error fetching cycles for dropdown:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch cycles for dropdown",
      error: error.message,
    });
  }
};

// Get current active cycle
exports.getCurrentActiveCycle = async (req, res) => {
  try {
    const { frequency } = req.query;

    // First try to get currently active cycle with frequency filter
    let queryFilter = {
      isActive: true,
      "cycles.isActive": true,
      "cycles.startDate": { $lte: new Date() },
      "cycles.endDate": { $gte: new Date() },
    };

    // Add frequency filter if provided
    if (frequency) {
      queryFilter.frequency = frequency;
    }

    let activeCycle = await ReviewCycle.findOne(queryFilter);

    // If no active cycle found, try to get the current cycle based on date and settings
    if (!activeCycle) {
      const currentBSYear = getCurrentBSYear();
      const now = new Date();

      // Find any review cycle for current year
      let reviewCycleQuery = {
        bsYear: currentBSYear,
        isActive: true,
      };

      // Add frequency filter if provided
      if (frequency) {
        reviewCycleQuery.frequency = frequency;
      }

      let reviewCycle = await ReviewCycle.findOne(reviewCycleQuery);

      if (!reviewCycle) {
        // If no cycle exists for current year, create a default one

        const defaultFrequency = frequency || "Quarterly";
        const systemUserId = req.user?._id || "000000000000000000000000";

        reviewCycle = await ReviewCycle.generateCyclesForYear(
          currentBSYear,
          defaultFrequency,
          systemUserId,
          new Date(currentBSYear, 0, 1)
        );
      }

      // Find the current cycle based on date
      const currentSubCycle = reviewCycle.cycles.find(
        (cycle) => cycle.startDate <= now && cycle.endDate >= now
      );

      if (currentSubCycle) {
        // Auto-activate this cycle
        await reviewCycle.activateCycle(currentSubCycle.order, req.user.empId);

        // Get the updated cycle
        activeCycle = await ReviewCycle.getCurrentActiveCycle();
      }
    }

    if (!activeCycle) {
      return res.status(404).json({
        success: false,
        message:
          "No active review cycle found. Please check your review cycle settings.",
      });
    }

    res.status(200).json({
      success: true,
      data: activeCycle,
    });
  } catch (error) {
    console.error("Error fetching current active cycle:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch current active cycle",
      error: error.message,
    });
  }
};

// Activate a specific cycle
exports.activateCycle = async (req, res) => {
  try {
    const { cycleId } = req.params;
    const { cycleOrder } = req.body;
    const userId = req.user?.id;

    if (!cycleOrder) {
      return res.status(400).json({
        success: false,
        message: "Cycle order is required",
      });
    }

    const reviewCycle = await ReviewCycle.findById(cycleId);
    if (!reviewCycle) {
      return res.status(404).json({
        success: false,
        message: "Review cycle not found",
      });
    }

    const activatedCycle = await reviewCycle.activateCycle(
      parseInt(cycleOrder),
      userId
    );

    res.status(200).json({
      success: true,
      message: `Successfully activated ${activatedCycle.name}`,
      data: activatedCycle,
    });
  } catch (error) {
    console.error("Error activating cycle:", error);
    res.status(500).json({
      success: false,
      message: "Failed to activate cycle",
      error: error.message,
    });
  }
};

// Complete a cycle
exports.completeCycle = async (req, res) => {
  try {
    const { cycleId } = req.params;
    const { cycleOrder } = req.body;
    const userId = req.user?.id;

    if (!cycleOrder) {
      return res.status(400).json({
        success: false,
        message: "Cycle order is required",
      });
    }

    const reviewCycle = await ReviewCycle.findById(cycleId);
    if (!reviewCycle) {
      return res.status(404).json({
        success: false,
        message: "Review cycle not found",
      });
    }

    const completedCycle = await reviewCycle.completeCycle(
      parseInt(cycleOrder),
      userId
    );

    res.status(200).json({
      success: true,
      message: `Successfully completed ${completedCycle.name}`,
      data: completedCycle,
    });
  } catch (error) {
    console.error("Error completing cycle:", error);
    res.status(500).json({
      success: false,
      message: "Failed to complete cycle",
      error: error.message,
    });
  }
};

// Update review cycle
exports.updateReviewCycle = async (req, res) => {
  try {
    const { cycleId } = req.params;
    const userId = req.user?.id;
    const updateData = req.body;

    const reviewCycle = await ReviewCycle.findById(cycleId);
    if (!reviewCycle) {
      return res.status(404).json({
        success: false,
        message: "Review cycle not found",
      });
    }

    // Update basic fields
    if (updateData.name) reviewCycle.name = updateData.name;
    if (updateData.frequency) reviewCycle.frequency = updateData.frequency;
    if (updateData.isActive !== undefined)
      reviewCycle.isActive = updateData.isActive;

    // Update specific cycle if provided
    if (updateData.cycleOrder && updateData.cycleData) {
      const targetCycle = reviewCycle.cycles.find(
        (cycle) => cycle.order === updateData.cycleOrder
      );
      if (targetCycle) {
        Object.assign(targetCycle, updateData.cycleData);
      }
    }

    reviewCycle.updatedBy = userId;
    await reviewCycle.save();

    res.status(200).json({
      success: true,
      message: "Review cycle updated successfully",
      data: reviewCycle,
    });
  } catch (error) {
    console.error("Error updating review cycle:", error);
    res.status(500).json({
      success: false,
      message: "Failed to update review cycle",
      error: error.message,
    });
  }
};

// Delete review cycle
exports.deleteReviewCycle = async (req, res) => {
  try {
    const { cycleId } = req.params;

    const reviewCycle = await ReviewCycle.findById(cycleId);
    if (!reviewCycle) {
      return res.status(404).json({
        success: false,
        message: "Review cycle not found",
      });
    }

    // Check if any cycle is currently active
    const hasActiveCycle = reviewCycle.cycles.some((cycle) => cycle.isActive);
    if (hasActiveCycle) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete review cycle with active cycles",
      });
    }

    await ReviewCycle.findByIdAndDelete(cycleId);

    res.status(200).json({
      success: true,
      message: "Review cycle deleted successfully",
    });
  } catch (error) {
    console.error("Error deleting review cycle:", error);
    res.status(500).json({
      success: false,
      message: "Failed to delete review cycle",
      error: error.message,
    });
  }
};

// Get year info (for frontend display) - Primary English AD
exports.getYearInfo = async (req, res) => {
  try {
    const { year } = req.query;
    const targetYear = year ? parseInt(year) : new Date().getFullYear();

    // English calendar boundaries
    const yearStartDate = new Date(targetYear, 0, 1);
    const yearEndDate = new Date(targetYear, 11, 31);

    res.status(200).json({
      success: true,
      data: {
        year: targetYear,
        currentYear: new Date().getFullYear(),
        yearStartDate: yearStartDate,
        yearEndDate: yearEndDate,
        isCurrentYear: targetYear === new Date().getFullYear(),
      },
    });
  } catch (error) {
    console.error("Error fetching year info:", error);
    res.status(500).json({
      success: false,
      message: "Failed to fetch year info",
      error: error.message,
    });
  }
};
