const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const historyAction = {
  // Applicant actions
  APPLICANT_CREATED: "applicant_created",
  APPLICANT_UPDATED: "applicant_updated",
  APPLICANT_STATUS_CHANGED: "applicant_status_changed",
  STATUS_CHANGED_TO_DID_NOT_JOIN: "status_changed_to_did_not_join",
  REJECTION_EMAIL_SENT: "rejection_email_sent",
  
  // Onboarding actions
  ONBOARDING_STARTED: "onboarding_started",
  ONBOARDING_UPDATED: "onboarding_updated",
  ONBOARDING_COMPLETED: "onboarding_completed",
  ONBOARDING_REJECTED: "onboarding_rejected",
  ONBOARDING_CANCELLED: "onboarding_cancelled",
  APPLICANT_MERGED: "applicant_merged"
};

const historySchema = new Schema({
  // References
  applicantId: {
    type: Schema.Types.ObjectId,
    ref: "applicantModel",
    required: true
  },
  onboardingId: {
    type: Schema.Types.ObjectId,
    ref: "Onboarding"
  },
  
  // Action details
  action: {
    type: String,
    required: true
  },
  
  // Status tracking
  oldStatus: String,
  newStatus: String,
  
  // Changed fields
  changes: {
    type: Schema.Types.Mixed,
    default: {}
  },
  
  // Who made the change
  changedBy: {
    type: Schema.Types.ObjectId,
    ref: "userModel",
    required: false
  },
  
  // Additional context
  notes: String,
  isArchived: {
    type: Boolean,
    default: false
  }
}, {
  timestamps: true
});

// Indexes for faster lookups
historySchema.index({ applicantId: 1, createdAt: -1 });
historySchema.index({ onboardingId: 1, createdAt: -1 });
historySchema.index({ action: 1, createdAt: -1 });

const ApplicationHistory = mongoose.model("ApplicationHistory", historySchema);
module.exports = { ApplicationHistory, historyAction };
