const mongoose = require("mongoose");

const wfhApplicableToSchema = new mongoose.Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      index: true,
    },
    assignmentType: {
      type: String,
      enum: ['regular', 'date_based'],
      default: 'regular'
    },
    endDate: {
      type: Date,
      required: function() {
        return this.assignmentType === 'date_based';
      }
    },
    wfhdayused: [
      {
        year: {
          type: Number,
        },
        month: {
          type: String,
          enum: [
            "January",
            "February",
            "March",
            "April",
            "May",
            "June",
            "July",
            "August",
            "September",
            "October",
            "November",
            "December",
            "Baisakh",
            "Jestha",
            "Asar",
            "Shrawan",
            "Bhadra",
            "Aswin",
            "Kartik",
            "Mangsir",
            "Poush",
            "Magh",
            "Falgun",
            "Chaitra",
          ],
        },
        days: {
          type: Number,
          min: 0,
        },
        dates: {
          type: [String],
          //[YYYY/MM/DD,YYYY/MM/DD]
        },
      },
    ],
  },
  {
    timestamps: true,
  }
);
const WFHGroup = new mongoose.Schema(
  {
    wfh_group_name: { type: String },
    maximumDaysAllowed: { type: Number },
    applicableTo: [wfhApplicableToSchema],
    wfh_group_type: { type: String, enum: ["regular", "partial"] },
  },
  {
    timestamps: true,
  }
);
const WFHGroupRepository = mongoose.model("wfhgroup", WFHGroup);
module.exports = WFHGroupRepository;
