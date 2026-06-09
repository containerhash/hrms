const { Schema, default: mongoose } = require("mongoose");
const NepaliDate = require("nepali-date-converter");
const moment = require("moment");

let nepaliDate = new NepaliDate();
let formatedNepaliDate = nepaliDate.format("YYYY-MM-DD");

const adDate = new Date();
const dateUtc = moment.utc(adDate, "YYYY-MM-DD").format();

const dateValidator = function (value) {
  if (value) return value >= this.checkOutDate;
  else return true;
};

const statusEnums = ["available", "assigned", "damaged", "donated", "unusable"];
const eventEnums = [
  "created",
  "checkOut",
  "checkIn",
  "damaged",
  "donated",
  "unusable",
  "audit",
];

const assetHistorySchema = new Schema({
  date: { type: Date, default: dateUtc },
  event: {
    type: String,
    enums: eventEnums,
    default: "created",
    required: true,
  },
  status: {
    type: String,
    required: true,
    enum: statusEnums,
    default: "available",
    lowercase: true,
  },
  changedFrom: { type: String },
  changedTo: { type: String },
  actionBy: { type: String, required: true },
  assignEmp: { type: String, default: " - " },
  note: { type: String, required: true },
});

const assetSchema = new Schema(
  {
    assetTagId: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      alias: "Asset Tag ID",
    },
    description: {
      type: String,
      required: true,
      alias: "Description",
    },
    status: {
      type: String,
      required: true,
      enum: statusEnums,
      default: "available",
      lowercase: true,
      alias: "Status",
    },
    event: {
      type: String,
      enums: eventEnums,
      default: "created",
      required: true,
    },
    damagedDate: {
      type: Date,
      alias: "Damaged Date",
    },
    damagedNote: { type: String, alias: "Damaged Note" },
    unusableDate: {
      type: Date,
      alias: "Unusable Date",
    },
    unusableNote: { type: String, alias: "Unusable Note" },
    donatedDate: {
      type: Date,
      alias: "Donated Date",
    },
    donatedTo: {
      type: String,
      alias: "Donated To",
    },
    donatedValue: {
      type: Number,
      default: function () {
        return this.parent().cost || 0;
      },
      min: 0,
      alias: "Donated Value",
    },
    donatedNote: { type: String, alias: "Donated Note" },
    category: {
      type: Schema.Types.ObjectId,
      ref: "AssetCategory",
      alias: "Category",
    },
    purchasedFrom: {
      type: String,
      alias: "Purchased From",
    },
    purchasedDate: {
      type: Date,
      required: true,
      alias: "Purchased Date",
    },
    brand: { type: String, required: true, alias: "Brand" },
    model: { type: String, required: true, alias: "Model" },
    cost: {
      type: Number,
      required: true,
      alias: "Cost",
      min: 0,
    },
    serialNumber: { type: String, alias: "Serial Number" },
    department: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Department",
    },
    location: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "companyLocation",
      alias: "Location",
    },
    locationDescription: {
      type: String,
      alias: "Location Description",
    },
    checkOutDate: {
      type: Date,
      default: "",
      alias: "CheckOut Date",
      validate: {
        validator: dateValidator,
        message:
          "Check Out Date must be greater than or equal to Check In Date",
      },
    },
    dueDate: {
      type: Date,
      alias: "Due Date",
      default: "",
      validate: {
        validator: dateValidator,
        message: "Due Date must be greater than or equal to Check Out Date",
      },
    },
    assignedTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: false,
      alias: "Assigned To Person",
    },
    checkOutNote: { type: String, alias: "CheckOut Note" },
    checkInDate: {
      type: Date,
      default: "",
      alias: "CheckIn Date",
    },
    checkInNote: { type: String, alias: "CheckIn Note" },
    warrantyExpiryDate: {
      type: Date,
      alias: "Warranty Expiry Date",
    },
    warranty: { type: Number, alias: "Warranty Length (months)" },
    warrantyNote: { type: String, alias: "Warranty Note" },
    image: { type: [String] },
    isDeleted: {
      type: Boolean,
      required: true,
      default: false,
    },
    createdAtInBS: {
      type: Date,
      default: new Date(formatedNepaliDate),
    },
    assetHistory: [assetHistorySchema],
  },
  { timestamps: true }
);

assetSchema.pre("save", function (next) {
  if (
    this.isModified("warrantyExpiryDate") ||
    this.isModified("purchasedDate")
  ) {
    const warrantyExpiryDateDiff = moment(this.warrantyExpiryDate);
    const purchasedDateDiff = moment(this.purchasedDate);
    this.warranty = warrantyExpiryDateDiff.diff(purchasedDateDiff, "months");
    next();
  }
  return next();
});

assetSchema.pre("findOneAndUpdate", async function (next) {
  if (
    this._update &&
    ("warrantyExpiryDate" in this._update || "purchasedDate" in this._update)
  ) {
    const docToUpdate = await this.model.findOne(this.getQuery());
    const warrantyExpiryDate =
      this._update.warrantyExpiryDate || docToUpdate.warrantyExpiryDate;
    const purchasedDate =
      this._update.purchasedDate || docToUpdate.purchasedDate;
    const warrantyExpiryDateDiff = moment(warrantyExpiryDate);
    const purchasedDateDiff = moment(purchasedDate);
    this._update.warranty = warrantyExpiryDateDiff.diff(
      purchasedDateDiff,
      "months"
    );
    next();
  }
  return next();
});

const assetModel = mongoose.model("AssetSchema", assetSchema);
// const assetHistoryModel = mongoose.model("assetHistory", assetHistorySchema);
module.exports = { assetModel };
