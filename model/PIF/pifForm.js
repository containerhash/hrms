const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const EducationSchema = new Schema(
  {
    level: { type: String },
    degree: { type: String },
    field: { type: String },
    college: { type: String },
    university: { type: String },
    marks: { type: String },
  },
  { _id: false }
);

const ExperienceSchema = new Schema(
  {
    organization: { type: String },
    position: { type: String },
    duration: { type: String },
  },
  { _id: false }
);

const PIFFormSchema = new Schema(
  {
    employeeId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
      index: true,
    },
    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
    },
    status: {
      type: String,
      enum: ["Assigned", "Draft", "Submitted"],
      default: "Assigned",
    },

    // Personal Information
    firstName: { type: String },
    middleName: { type: String },
    lastName: { type: String },
    dateOfBirth: { type: String },
    nationality: { type: String },
    gender: { type: String },
    maritalStatus: { type: String },
    dependents: { type: String },

    // Permanent Address
    permanentArea: { type: String },
    permanentWard: { type: String },
    permanentVDC: { type: String },
    permanentCity: { type: String },
    permanentProvince: { type: String },
    permanentMapLink: { type: String },

    // Current Address
    sameAsPermanent: { type: Boolean, default: false },
    currentArea: { type: String },
    currentWard: { type: String },
    currentVDC: { type: String },
    currentCity: { type: String },
    currentProvince: { type: String },
    currentMapLink: { type: String },

    // Education
    education: [EducationSchema],

    // Experience
    experience: [ExperienceSchema],

    // Medical & Emergency
    doctorName: { type: String },
    bloodGroup: { type: String },
    emergencyContactName: { type: String },
    emergencyRelationship: { type: String },
    emergencyPhone: { type: String },

    // Statutory & Banking
    panNumber: { type: String },
    citNumber: { type: String },
    ssfNumber: { type: String },
    bankName: { type: String },
    accountNumber: { type: String },
    branch: { type: String },
  },
  { timestamps: true }
);

const PIFForm = mongoose.model("PIFForm", PIFFormSchema);
module.exports = PIFForm;
