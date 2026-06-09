const mongoose = require("mongoose");

const assetCategorySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
    },
    categoryPrefix: {
      type: String,
      required: true,
      uppercase: true,
      validate: {
        validator: function (value) {
          return value.length <= 4;
        },
        message: "Asset Category cannot be more than 4 characters long.",
      },
    },
    description: {
      type: String,
      required: true,
    },
    isDeleted: {
      type: Boolean,
      required: true,
      default: false,
    },
    defaultAssetId: {
      type: String,
      default: "",
      uppercase: true,
    },
    assetColorCode: { type: String, required: true },
  },
  { timestamps: true }
);

const assetCategoryModel = mongoose.model("AssetCategory", assetCategorySchema);
module.exports = { assetCategoryModel };
