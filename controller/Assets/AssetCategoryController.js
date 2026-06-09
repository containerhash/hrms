const moment = require("moment");
const { getRandomHexColor } = require("../../Utils/colors.utils");
const { assetCategoryModel } = require("../../model/Asset/AssetCategory");
const { assetModel } = require("../../model/Asset/assetModel");
const { isValidObjectId, default: mongoose } = require("mongoose");
const Logger = require("../../../logger")("AssetCategory.js");

const createAssetCategory = async (req, res) => {
  try {
    const { name, categoryPrefix, ...rest } = req.body;

    const nameRegex = new RegExp(`^${name}$`, "i");
    const categoryPrefixRegex = new RegExp(`^${categoryPrefix}$`, "i");

    const assetCategoryExists = await assetCategoryModel.findOne({
      $or: [{ name: nameRegex }, { categoryPrefix: categoryPrefixRegex }],
    });

    if (assetCategoryExists) {
      return res.status(406).json({
        success: false,
        error: "Asset Category with same name or prefix exists",
      });
    }

    const assetColorCode = getRandomHexColor();
    const lastTwoDigitsOfYear = moment().format("YY");

    const category = await assetCategoryModel.create({
      name,
      categoryPrefix,
      defaultAssetId: `${categoryPrefix}-${lastTwoDigitsOfYear}`,
      assetColorCode,
      ...rest,
    });

    return res.status(201).json({
      success: true,
      message: "Asset category created successfully",
      category: {
        name: category.name,
        defaultAssetId: category.defaultAssetId,
      },
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error });
  }
};

const getAssetCategory = async (req, res) => {
  try {
    const oldassetCategory = await assetCategoryModel
      .find({ isDeleted: false })
      .select("name description categoryPrefix defaultAssetId createdAt");

    const assetCategory = oldassetCategory.map((category) => {
      const currentYear = moment().format("YY");
      const defaultAssetId = `${category.categoryPrefix}-${currentYear}`;
      return {
        ...category._doc,
        defaultAssetId,
      };
    });

    if (!assetCategory || assetCategory.length === 0) {
      return res
        .status(404)
        .json({ success: false, error: "Asset Category not found!" });
    }

    res.status(200).json({
      success: true,
      message: "Asset category fetched successfully",
      assetCategory,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error });
  }
};

const updateAssetCategory = async (req, res) => {
  try {
    const { id } = req.params;

    let assetCategoryId;
    if (id && isValidObjectId(id)) {
      assetCategoryId = mongoose.Types.ObjectId(id);
    } else {
      return res
        .status(500)
        .json({ success: false, error: "Asset Category Id is invalid!" });
    }

    const assetCategory = await assetCategoryModel
      .findByIdAndUpdate(
        assetCategoryId,
        {
          ...req.body,
        },
        { new: true }
      )
      .select("-_id name description categoryPrefix");

    if (!assetCategory) {
      return res
        .status(404)
        .json({ success: false, error: "Asset Category not found!" });
    }

    res.status(200).json({
      success: true,
      message: "Asset category updated successfully",
      assetCategory,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error });
  }
};

const deleteAssetCategory = async (req, res) => {
  try {
    const { id } = req.params;
    let assetCategoryId;
    if (id && isValidObjectId(mongoose.Types.ObjectId(id))) {
      assetCategoryId = mongoose.Types.ObjectId(id);
    } else {
      return res
        .status(500)
        .json({ success: false, error: "Asset Category Id is invalid!" });
    }

    const assetCategoryAssigned = await assetModel.countDocuments({
      category: assetCategoryId,
    });

    if (assetCategoryAssigned) {
      return res.status(400).json({
        success: false,
        error: "Cannot Delete - Asset Category is assigned!",
      });
    }

    const assetCategory = await assetCategoryModel.findByIdAndUpdate(
      assetCategoryId,
      { isDeleted: true }
    );

    if (!assetCategory) {
      return res
        .status(404)
        .json({ success: false, error: "Asset Category not found!" });
    }

    res.status(200).json({
      success: true,
      message: "Asset category deleted successfully",
      assetCategoryName: assetCategory.name,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, error });
  }
};

module.exports = {
  createAssetCategory,
  getAssetCategory,
  updateAssetCategory,
  deleteAssetCategory,
};
