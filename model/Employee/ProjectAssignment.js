const mongoose = require("mongoose");

const AssignmentStatus = {
  ACTIVE: 'active',
  COMPLETED: 'completed',
  TRANSFERRED: 'transferred',
  TERMINATED: 'terminated',
  RESIGNED: 'resigned'
};

const AssignmentEventType = {
  ONBOARDED: 'onboarded',
  JOINED: 'joined',
  TRANSFERRED: 'transferred',
  TERMINATED: 'terminated',
  RESIGNED: 'resigned',
  REJOINED: 'rejoined'
};

const ProjectAssignmentSchema = new mongoose.Schema(
  {
    employee: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Employee",
      required: true,
      index: true,
    },
    eventType: {
      type: String,
      enum: Object.values(AssignmentEventType),
      required: true,
      index: true,
    },
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    projectName: {
      type: String,
      required: true,
    },
    designation: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Designation",
    },
    designationName: {
      type: String,
    },
    effectiveDate: {
      type: Date,
      required: true,
      default: Date.now,
      index: true,
    },
    endDate: {
      type: Date,
      index: true,
    },
    status: {
      type: String,
      enum: Object.values(AssignmentStatus),
      default: AssignmentStatus.ACTIVE,
      index: true,
    },
    remarks: {
      type: String,
    },
    isCurrent: {
      type: Boolean,
      default: true,
      index: true,
    },
    autoSummary: {
      type: String,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
    updatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },
  },
  { 
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true }
  }
);

// Indexes for better query performance
ProjectAssignmentSchema.index({ employee: 1, isCurrent: 1 });
ProjectAssignmentSchema.index({ project: 1, isCurrent: 1 });
ProjectAssignmentSchema.index({ eventType: 1, effectiveDate: -1 });

// Pre-save hook to update isCurrent and autoSummary
ProjectAssignmentSchema.pre('save', async function(next) {
  // Update isCurrent based on dates
  const now = new Date();
  this.isCurrent = (!this.endDate || this.endDate >= now) && this.effectiveDate <= now;
  
  // Generate auto summary
  this.autoSummary = this.generateSummary();
  
  // Ensure project name is in sync
  if (this.isModified('project') && !this.projectName) {
    try {
      const project = await mongoose.model('Project').findById(this.project);
      if (project) {
        this.projectName = project.name;
      }
    } catch (error) {
      return next(error);
    }
  }
  
  // Ensure designation name is in sync
  if (this.isModified('designation') && !this.designationName) {
    try {
      const designation = await mongoose.model('Designation').findById(this.designation);
      if (designation) {
        this.designationName = designation.name;
      }
    } catch (error) {
      return next(error);
    }
  }
  
  next();
});

// Method to generate human-readable summary
ProjectAssignmentSchema.methods.generateSummary = function() {
  const formatDate = (date) => date ? new Date(date).toLocaleDateString() : 'present';
  const fromDate = formatDate(this.effectiveDate);
  const toDate = this.endDate ? formatDate(this.endDate) : 'present';
  const projectName = this.projectName || 'the project';
  const designation = this.designationName ? ` as ${this.designationName}` : '';
  
  switch(this.eventType) {
    case AssignmentEventType.ONBOARDED:
      return `Onboarded to ${projectName}${designation} on ${fromDate}`;
      
    case AssignmentEventType.JOINED:
      return `Started working on ${projectName}${designation} from ${fromDate} to ${toDate}`;
      
    case AssignmentEventType.TRANSFERRED:
      return `Transferred to ${projectName}${designation} on ${fromDate}`;
      
    case AssignmentEventType.TERMINATED:
      return `Assignment terminated from ${projectName} on ${fromDate}`;
      
    case AssignmentEventType.RESIGNED:
      return `Resigned from ${projectName} on ${fromDate}`;
      
    case AssignmentEventType.REJOINED:
      return `Rejoined ${projectName}${designation} on ${fromDate}`;
      
    default:
      return `Project assignment updated for ${projectName} on ${fromDate}`;
  }
};
ProjectAssignmentSchema.virtual('autoSummary').get(function() {
  const dateStr = this.effectiveDate?.toLocaleDateString() || 'a future date';
  const projectName = this.projectName || 'a project';
  
  switch(this.eventType) {
    case 'onboarded':
      return `Onboarded to ${projectName} on ${dateStr}`;
    case 'joined':
      return `Started working on ${projectName} on ${dateStr}`;
    case 'transferred':
      return `Transferred to ${projectName} on ${dateStr}`;
    default:
      return `Project assignment updated for ${projectName} on ${dateStr}`;
  }
});

// Pre-save hook to ensure projectName is always in sync
ProjectAssignmentSchema.pre('save', async function(next) {
  if (this.isModified('project') && !this.projectName) {
    try {
      const project = await mongoose.model('Project').findById(this.project);
      if (project) {
        this.projectName = project.name;
      }
    } catch (error) {
      return next(error);
    }
  }
  next();
});

const ProjectAssignment = mongoose.model("ProjectAssignment", ProjectAssignmentSchema);

module.exports = {
  ProjectAssignment,
  AssignmentStatus,
  AssignmentEventType
};
