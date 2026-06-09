const {
  ObjectiveCategory,
} = require("../../model/PerformanceManagement/ObjectiveCategory");
const { Objective } = require("../../model/PerformanceManagement/Objective");
const Logger = require("./../../../logger")("ObjectiveCategoryController.js");

const createCategory = async (req, res) => {
  try {
    // Validate input
    if (!req.body.name || req.body.name.trim() === '') {
      return res.status(400).json({ message: "Category name is required" });
    }

    const category = new ObjectiveCategory(req.body);
    await category.save();

    res.status(201).json({ message: "Objective Category Created", category });
  } catch (e) {
    Logger.printError(e, req);

    // Handle duplicate key error
    if (e.code === 11000) {
      return res.status(400).json({
        message: "Category name already exists",
        error: "DUPLICATE_NAME"
      });
    }

    res.status(400).json({ message: "Failed to create category", error: e.message });
  }
};

const getAllCategory = async (req, res) => {
  try {
    const { page = 1, limit = 10, search = '' } = req.query;

    // Build search query
    const query = search
      ? {
        $or: [
          { name: { $regex: search, $options: 'i' } },
          { description: { $regex: search, $options: 'i' } }
        ]
      }
      : {};

    const total = await ObjectiveCategory.countDocuments(query);
    const allCategory = await ObjectiveCategory.find(query)
      .limit(limit * 1)
      .skip((page - 1) * limit)
      .sort({ createdAt: -1 });

    res.status(200).json({
      message: "Objective Category Fetched Successful",
      allCategory,
      total,
      page: parseInt(page),
      pages: Math.ceil(total / limit)
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", error: e.message });
  }
};

const getCategoryById = async (req, res) => {
  const { id } = req.params;
  try {
    const category = await ObjectiveCategory.findById(id);
    res
      .status(200)
      .json({ message: "Objective Category Fetched Successful", category });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const deleteCategory = async (req, res) => {
  const { id } = req.params;
  try {
    const categotyInObjective = await Objective.find({ category: id });
    // Check if the Category is associated with a Objective
    if (categotyInObjective.length > 0) {
      return res
        .status(400)
        .json({
          message: "Cannot Delete Category associated with a Objective",
        });
    }
    const category = await ObjectiveCategory.findByIdAndDelete(id);
    res
      .status(200)
      .json({ message: "Objective Category Deleted Successfully", category });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const updateCategory = async (req, res) => {
  const { id } = req.params;
  try {
    // Validate input
    if (req.body.name && req.body.name.trim() === '') {
      return res.status(400).json({ message: "Category name cannot be empty" });
    }

    const category = await ObjectiveCategory.findByIdAndUpdate(id, req.body, {
      new: true,
      runValidators: true,
    });

    if (!category) {
      return res.status(404).json({ message: "Category not found" });
    }

    res.status(200).json({ message: "Objective Category Updated Successfully", category });
  } catch (e) {
    Logger.printError(e, req);

    // Handle duplicate key error
    if (e.code === 11000) {
      return res.status(400).json({
        message: "Category name already exists",
        error: "DUPLICATE_NAME"
      });
    }

    res.status(400).json({ message: "Failed to update category", error: e.message });
  }
};

module.exports = {
  createCategory,
  getAllCategory,
  getCategoryById,
  updateCategory,
  deleteCategory,
};
