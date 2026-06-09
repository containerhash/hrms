const mongoose = require("mongoose");
const departmentSchema = new mongoose.Schema({
  departmentName: {
    type: String,
    required: true,
  },
  departmentHead: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Employee",
    required: true,
  },
  parentDepartment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Department",
    required: false,
  },

  description: {
    type: String,
    required: false,
  },
});

const Department = mongoose.model("Department", departmentSchema);
module.exports = Department;
