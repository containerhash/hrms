const mongoose = require("mongoose");

// Import models
const Shift = require("../../model/Shift/shifts");
const Weekend = require("../../models/Weekend");

// Register models if not already registered
if (!mongoose.models.shiftModel) {
  mongoose.model("shiftModel", Shift.schema);
}
if (!mongoose.models.Weekend) {
  mongoose.model("Weekend", Weekend.schema);
}

// Get model references
const ShiftModel = mongoose.model("shiftModel");
const WeekendModel = mongoose.model("Weekend");

const getWeekends = async (req) => {
  try {
    const { shiftId, isRecurring } = req.query;
    const query = {};

    if (shiftId) {
      query.shiftId = shiftId;
    }

    if (isRecurring !== undefined) {
      query.isRecurring = isRecurring === "true";
    }

    const weekends = await WeekendModel.find(query).populate({
      path: "shiftId",
      select: "shiftName workingDay",
      model: "shiftModel",
    });

    // Format the response
    const formattedWeekends = weekends.map((weekend) => {
      const weekendObj = weekend.toObject();

      // Handle both weekendDays and selectedDays for backward compatibility
      const daysData = weekendObj.weekendDays || weekendObj.selectedDays || {};

      // Ensure daysData is properly formatted as an object
      const daysObject =
        daysData instanceof Map ? Object.fromEntries(daysData) : daysData;

      // Ensure each value is an array
      const formattedDays = {};
      for (const [key, value] of Object.entries(daysObject || {})) {
        formattedDays[key] = Array.isArray(value)
          ? value
          : [value].filter(Boolean);
      }

      // Include all fields from the document
      const result = {
        ...weekendObj,
        selectedDays: formattedDays,
      };

      // Remove the original weekendDays field to avoid duplication
      delete result.weekendDays;

      return result;
    });

    return {
      status: 200,
      success: true,
      response: {
        success: true,
        data: formattedWeekends,
        message: "Weekend configurations retrieved successfully",
        count: formattedWeekends.length,
      },
    };
  } catch (error) {
    console.error("Error getting weekend configurations:", error);
    return {
      status: 500,
      success: false,
      message: "Failed to get weekend configurations",
      error: error.message,
    };
  }
};

const createWeekend = async (req) => {
  try {
    const {
      shiftId,
      isRecurring = true, // Default to recurring
      month,
      year,
      selectedDays,
      dates = [], // For non-recurring, array of date strings
    } = req.body;

    // Validate required fields
    if (!shiftId) {
      return {
        status: 400,
        success: false,
        message: "Shift ID is required",
      };
    }

    // Validate selectedDays
    if (!selectedDays || (isRecurring && !Object.keys(selectedDays).length)) {
      return {
        status: 400,
        success: false,
        message: "Selected days are required",
      };
    }

    // For non-recurring, validate dates array
    if (!isRecurring && (!Array.isArray(dates) || !dates.length)) {
      return {
        status: 400,
        success: false,
        message: "Dates array is required for non-recurring configurations",
      };
    }

    // Check for existing configuration
    const existingQuery = {
      shiftId,
      isRecurring,
      ...(!isRecurring && { month, year }),
    };

    let weekendConfig = await WeekendModel.findOne(existingQuery);

    const configData = {
      shiftId,
      isRecurring,
      selectedDays,
      ...(!isRecurring && {
        month: parseInt(month),
        year: parseInt(year),
        dates: dates.map((date) => new Date(date)),
      }),
      createdBy: req.user.empId || req.user.id,
    };

    if (weekendConfig) {
      // Update existing configuration
      Object.assign(weekendConfig, configData);
      await weekendConfig.save();
    } else {
      // Create new configuration
      weekendConfig = new WeekendModel(configData);
      await weekendConfig.save();
    }

    // Populate shift details for response
    const populatedConfig = await WeekendModel.findById(
      weekendConfig._id
    ).populate({
      path: "shiftId",
      select: "shiftName workingDay",
      model: "shiftModel",
    });

    return {
      status: 201,
      success: true,
      message: "Weekend configuration saved successfully",
      data: populatedConfig.toObject(),
    };
  } catch (error) {
    console.error("Error saving weekend configuration:", error);
    return {
      status: 500,
      success: false,
      message: "Failed to save weekend configuration",
      error:
        process.env.NODE_ENV === "development"
          ? error.message
          : "Internal server error",
    };
  }
};

const deleteWeekend = async (req) => {
  const { id } = req.params;

  if (!id) {
    return {
      status: 400,
      success: false,
      message: "Weekend configuration ID is required",
    };
  }

  try {
    const result = await WeekendModel.findByIdAndDelete(id).lean();

    if (!result) {
      return {
        status: 404,
        success: false,
        message: "Weekend configuration not found",
      };
    }

    return {
      status: 200,
      success: true,
      message: "Weekend configuration deleted successfully",
      data: { id },
    };
  } catch (error) {
    console.error(`DELETE /weekends/${id} - Error:`, error);
    return {
      status: 500,
      success: false,
      message: "Failed to delete weekend configuration",
      error:
        process.env.NODE_ENV === "development"
          ? error.message
          : "Internal server error",
    };
  }
};

module.exports = {
  getWeekends,
  createWeekend,
  deleteWeekend,
};
