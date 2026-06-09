const mongoose = require("mongoose");

const SocialSchema = new mongoose.Schema({
  type: String,
  url: String,
});

const LocationSchema = new mongoose.Schema({
  primary: String,
  secondary: String,
});

const SystemInformationSchema = new mongoose.Schema({
  LeaveApprovalLevel: Number,
  CalendarType: { type: String, enum: ["English", "Nepali"] },
  CurrencyPrefix: { type: String, enum: ["$", "Rs"] },
  //FiscalYear:[]
});
const HandbookSchema = new mongoose.Schema({
  filename: String,
  url: String,
});
const FiscalYearschema = new mongoose.Schema({
  startDate: String,
  endDate: String,
  description: String,
});

const PerksSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
    },
    email: {
      type: String,
      required: true,
      unique: true,
    },
    website: [String],
    contact: [String],
    social: [SocialSchema],
    location: LocationSchema,
    handbook: [HandbookSchema],
    logo: {
      type: String,
    },
    SystemInformation: SystemInformationSchema,
    FiscalYear: [FiscalYearschema],
  },
  { timestamps: true }
);

const Company = mongoose.model("company", PerksSchema);
module.exports = Company;
