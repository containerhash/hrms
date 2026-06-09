const mongoose = require("mongoose");
const designationSchema = new mongoose.Schema({
  title: {
    type: String,
    required: true,
  },
  description: {
    type: String,
    required: false,
  },
  type: {
    type: String,
    enum: ["single", "multi"],
    default: "single",
    required: true,
  },
  isAssigned: {
    type: Boolean,
    default: false,
    // For single-level designations, tracks if any employee has this designation
  },
  maxLevels: {
    type: Number,
    min: 1,
    max: 4,
    default: 1,
    required: function () {
      return this.type === "multi";
    },
  },
  levels: [{
    level: {
      type: Number,
      required: true,
      min: 1,
      max: 4,
    },
    title: {
      type: String,
      required: true,
    },
    isAssigned: {
      type: Boolean,
      default: false,
    }
  }],
}, {
  timestamps: true
});

// Index for efficient queries
designationSchema.index({ type: 1 });
designationSchema.index({ "levels.level": 1 });

const Designation = mongoose.model("Designation", designationSchema);
module.exports = Designation;
