const mongoose = require("mongoose");
const { ObjectiveTemplate } = require("../../model/PerformanceManagement/ObjectiveTemplate");
const { Employee } = require("../../model/Employee/Employee");
const { convertToObjectId } = require("../../Utils");
const Logger = require("./../../../logger")("ObjectiveTemplateController.js");

const createTemplate = async (req, res) => {
  try {
    const {
      name,
      description,
      category,
      kpis,
      templateType,
      estimatedDuration,
      difficulty,
      createdBy,
    } = req.body;

    // Validate required fields
    if (!name || !description || !category || !createdBy) {
      return res.status(400).json({
        message: "Name, description, category, and createdBy are required",
      });
    }

    const template = new ObjectiveTemplate({
      name,
      description,
      category,
      kpis: kpis || [],
      templateType: templateType || "individual",
      estimatedDuration,
      difficulty: difficulty || "medium",
      createdBy,
    });

    const savedTemplate = await template.save();
    
    const populatedTemplate = await ObjectiveTemplate.findById(savedTemplate._id)
      .populate("category", ["name"])
      .populate("createdBy", ["employeeName"]);

    res.status(200).json({
      message: "Objective template created successfully",
      template: populatedTemplate,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const getTemplates = async (req, res) => {
  try {
    const { createdBy, cycle, templateType, isActive } = req.query;
    
    let query = { isActive: isActive !== "false" };
    
    // Filter by template type if specified
    if (templateType) {
      query.templateType = templateType;
    }

    // Return all templates - admin and manager can see all templates
    // The createdBy filter is no longer applied to allow viewing all templates
    
    let templates = await ObjectiveTemplate.find(query)
      .populate("category", ["name"])
      .populate("createdBy", ["employeeName"])
      .sort({ createdAt: -1 });

    // Filter by cycle if provided (based on creation date)
    if (cycle) {
      const ReviewCycle = require("../../model/PerformanceManagement/ReviewCycle").ReviewCycle;
      const [cycleId, cycleOrder] = cycle.split("_");

      if (cycleId && cycleOrder) {
        try {
          const reviewCycle = await ReviewCycle.findById(cycleId);
          if (reviewCycle) {
            const targetCycle = reviewCycle.cycles.find(
              (cycle) => cycle.order === parseInt(cycleOrder)
            );

            if (targetCycle) {
              templates = templates.filter((template) => {
                if (!template.createdAt) return false;
                const createdDate = new Date(template.createdAt);
                const startDate = new Date(targetCycle.startDate);
                const endDate = new Date(targetCycle.endDate);

                return createdDate >= startDate && createdDate <= endDate;
              });
            }
          }
        } catch (error) {
          Logger.printError("Error filtering by review cycle: " + error);
        }
      }
    }

    res.status(200).json({
      message: "Templates fetched successfully",
      templates,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const getTemplateById = async (req, res) => {
  try {
    const { id } = req.params;
    
    const template = await ObjectiveTemplate.findById(id)
      .populate("category", ["name"])
      .populate("createdBy", ["employeeName"]);

    if (!template) {
      return res.status(404).json({ message: "Template not found" });
    }

    res.status(200).json({
      message: "Template fetched successfully",
      template,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const updateTemplate = async (req, res) => {
  try {
    const { id } = req.params;
    const currentUserRole = req.user?.role;
    const currentEmployeeId = req.user?.id;

    const existingTemplate = await ObjectiveTemplate.findById(id);
    if (!existingTemplate) {
      return res.status(404).json({ message: "Template not found" });
    }

    // Permission check - only admins, managers and creators can edit
    if (currentUserRole !== "ADMIN" && currentUserRole !== "MANAGER" && 
        existingTemplate.createdBy?.toString() !== currentEmployeeId?.toString()) {
      return res.status(403).json({ 
        message: "You can only edit your own templates" 
      });
    }

    const updateData = { ...req.body };
    
    // Don't allow updating certain fields directly
    delete updateData.usageCount;
    delete updateData.createdBy;
    delete updateData.createdAt;

    const updatedTemplate = await ObjectiveTemplate.findByIdAndUpdate(
      id,
      updateData,
      { new: true }
    )
      .populate("category", ["name"])
      .populate("createdBy", ["employeeName"]);

    res.status(200).json({
      message: "Template updated successfully",
      template: updatedTemplate,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const deleteTemplate = async (req, res) => {
  try {
    const { id } = req.params;
    const currentUserRole = req.user?.role;
    const currentEmployeeId = req.user?.id;

    const existingTemplate = await ObjectiveTemplate.findById(id);
    if (!existingTemplate) {
      return res.status(404).json({ message: "Template not found" });
    }

    // Permission check - only admins, managers and creators can delete
    if (currentUserRole !== "ADMIN" && currentUserRole !== "MANAGER" && 
        existingTemplate.createdBy?.toString() !== currentEmployeeId?.toString()) {
      return res.status(403).json({ 
        message: "You can only delete your own templates" 
      });
    }

    // Check if template is being used in any assignments
    const AssignedObjective = require("../../model/PerformanceManagement/AssignedObjective").AssignedObjective;
    const assignmentsCount = await AssignedObjective.countDocuments({ templateId: id });
    
    if (assignmentsCount > 0) {
      // Soft delete by setting isActive to false
      await ObjectiveTemplate.findByIdAndUpdate(id, { isActive: false });
      return res.status(200).json({
        message: "Template deactivated successfully (was in use)",
      });
    }

    // Hard delete if not in use
    await ObjectiveTemplate.findByIdAndDelete(id);
    res.status(200).json({ message: "Template deleted successfully" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Internal server error" });
  }
};

const incrementUsageCount = async (templateId) => {
  try {
    await ObjectiveTemplate.findByIdAndUpdate(
      templateId,
      { $inc: { usageCount: 1 } }
    );
  } catch (error) {
    Logger.printError("Error incrementing template usage count: " + error);
  }
};

module.exports = {
  createTemplate,
  getTemplates,
  getTemplateById,
  updateTemplate,
  deleteTemplate,
  incrementUsageCount,
};
