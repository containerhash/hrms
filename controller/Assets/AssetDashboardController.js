const NepaliDate = require("nepali-date-converter");
const { assetModel } = require("../../model/Asset/assetModel");
const Logger = require("../../../logger")("AssetDashboard.js");

const getCategoryData = async (req, res) => {
  try {
    const aggregationPipeline = [
      {
        $lookup: {
          from: "assetcategories",
          localField: "category",
          foreignField: "_id",
          as: "category",
        },
      },
      {
        $unwind: {
          path: "$category",
          preserveNullAndEmptyArrays: false,
        },
      },
      {
        $group: {
          _id: "$category._id",
          name: { $first: "$category.name" },
          assetColorCode: { $first: "$category.assetColorCode" },
          value: { $sum: 1 },
        },
      },
    ];

    const pieChartData = await assetModel.aggregate(aggregationPipeline).exec();

    if (pieChartData && pieChartData.length === 0) {
      return res
        .status(400)
        .json({ success: false, error: "No Data Available!" });
    }

    res.status(200).json({
      success: true,
      message: "Asset category data fetched successfully!",
      pieChartData,
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, error: error || "Something went wrong" });
  }
};

const getAssetDashboardData = async (req, res) => {
  function getYearStartDateBS() {
    const currentDate = new Date();
    const nepaliDate = new NepaliDate(currentDate);
    return new Date(nepaliDate.getYear(), 0, 1); // Chaitra last of the previous year - 2080-12-31T18:15:00.000Z
  }

  function getYearEndDateBS() {
    const currentDate = new Date();
    const nepaliDate = new NepaliDate(currentDate);
    return new Date(nepaliDate.getYear(), 11, 32); // Chaitra last of the current year - 2081-12-31T18:15:00.000Z
    //This last day is unpredictable sometime it has 30 days and other times 31 days
    //TODO: MAke this last day dynamic.
  }

  try {
    const totalAssets = await assetModel.countDocuments({ isDeleted: false }); //if damaged = isDamaged then {isDeleted: false, isDamaged: false}

    const activeAssets = await assetModel
      .countDocuments({
        isDeleted: false,
        status: { $in: ["available", "assigned"] },
      })
      .lean();

    const assignedAssets = await assetModel.countDocuments({
      isDeleted: false,
      status: "assigned",
    });

    const availableAssets = await assetModel.countDocuments({
      isDeleted: false,
      status: "available",
    });

    const damagedAssets = await assetModel.countDocuments({
      isDeleted: false,
      status: "damaged",
    });

    const donatedAssets = await assetModel.countDocuments({
      isDeleted: false,
      status: "donated",
    });

    const totalCostAggregation = await assetModel.aggregate([
      {
        $match: { isDeleted: false },
      },
      {
        $group: {
          _id: null,
          totalCost: { $sum: "$cost" },
        },
      },
    ]);

    const totalCost =
      totalCostAggregation && totalCostAggregation.length > 0
        ? totalCostAggregation[0].totalCost
        : 0;

    const totalCostOfAssetsForFiscalYearAggregation =
      await assetModel.aggregate([
        {
          $match: {
            isDeleted: false,
            createdAtInBS: {
              $gt: getYearStartDateBS(),
              $lte: getYearEndDateBS(),
            },
          },
        },
        {
          $group: {
            _id: null,
            totalCost: { $sum: "$cost" },
          },
        },
      ]);

    const totalCostOfAssetsForFiscalYear =
      totalCostOfAssetsForFiscalYearAggregation &&
      totalCostOfAssetsForFiscalYearAggregation.length > 0
        ? totalCostOfAssetsForFiscalYearAggregation[0].totalCost
        : 0;

    return res.status(201).json({
      success: true,
      message: "Asset Dashboard Data fetched successfully",
      totalAssets,
      activeAssets,
      assignedAssets,
      availableAssets,
      damagedAssets,
      donatedAssets,
      totalCost,
      totalCostOfAssetsForFiscalYear,
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, error: error || "Something went wrong" });
  }
};

const getAllAssetAuditData = async (req, res) => {
  try {
    const assets = await assetModel.find(
      { isDeleted: false },
      { assetTagId: 1, assetHistory: 1 }
    );

    if (!assets) {
      return res
        .status(400)
        .json({ success: false, error: "Assets not found!" });
    }

    return res.status(200).json({
      success: true,
      message: "Asset Audit data fetched successfully!",
      assets,
    });
  } catch (error) {
    Logger.printError(error, req);
    res
      .status(500)
      .json({ success: false, error: error || "Something went wrong" });
  }
};

module.exports = {
  getCategoryData,
  getAssetDashboardData,
  getAllAssetAuditData,
};
