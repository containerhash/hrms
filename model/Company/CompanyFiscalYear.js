const mongoose = require("mongoose");

const companyFiscalYearSchema = new mongoose.Schema(
  {
    firmId: {
      type: String,
      required: true,
    },
    startDate: {
      type: Date,
      required: true,
    },
    endDate: {
      type: Date,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

const CompanyFiscalYear = mongoose.model(
  "companyFiscalYear",
  companyFiscalYearSchema
);
module.exports = CompanyFiscalYear;
