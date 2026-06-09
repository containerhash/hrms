const mongoose = require("mongoose");

const companyLocationSchema = new mongoose.Schema(
  {
    firmId: {
      type: String,
      required: true,
    },
    name: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

const CompanyLocation = mongoose.model(
  "companyLocation",
  companyLocationSchema
);
module.exports = CompanyLocation;
