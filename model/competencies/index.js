const { Schema, model } = require("mongoose");

const competencieCategorySchema = new Schema({
  title: { type: String, required: true },
  description: { type: String, required: true },
});

const jobRoleSchema = new Schema({
  title: { type: String, required: true, unique: true },
  description: { type: String },
});

const competencieSchema = new Schema({
  title: { type: String, required: true },
  category: {
    type: Schema.Types.ObjectId,
    ref: "competencieCategory",
    required: true,
  },
  position: {
    type: Schema.Types.ObjectId,
    ref: "JobRole",
    required: false,
  },
  designation: [
    {
      designationId: {
        type: Schema.Types.ObjectId,
        ref: "Designation",
      },
      level: {
        type: Number,
        default: null,
      },
    },
  ],
  description: { type: String, required: true },
  isCore: { type: Boolean, default: false },
  isDraft: { type: Boolean, default: false },
  statusHistory: [{
    status: {
      type: String,
      enum: ["Not Started", "Met", "Gap", "Exceed"],
      required: true
    },
    calculatedAt: {
      type: Date,
      required: true
    },
    source: {
      type: String,
      enum: ["performance_review", "manual", "system"],
      default: "performance_review"
    },
    level: {
      type: Number,
      min: 1,
      max: 5
    },
    maxRating: {
      type: Number,
      default: 5
    },
    targetLevel: {
      type: Number
    },
    triggeredBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel"
    }
  }],
  currentStatus: {
    type: String,
    enum: ["Not Started", "Met", "Gap", "Exceed"],
    default: "Not Started"
  },
  currentLevel: {
    type: Number,
    min: 1,
    max: 5
  },
  lastStatusUpdate: {
    type: Date,
    default: Date.now
  }
});

const Competencies = model("competencie", competencieSchema);
const CompetencieCategory = model(
  "competencieCategory",
  competencieCategorySchema
);
const JobRole = model("JobRole", jobRoleSchema);

module.exports = { Competencies, CompetencieCategory, JobRole };
