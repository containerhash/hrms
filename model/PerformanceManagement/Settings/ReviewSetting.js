const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const ReviewSettingSchema = new Schema(
  {
    // Workflow Configuration
    workflow: {
      requireSelfReview: { type: Boolean, default: true },
      requireManagerReview: { type: Boolean, default: true },
      requirePeerReview: { type: Boolean, default: false },
      requireHrReview: { type: Boolean, default: false },
      requireAcknowledgment: { type: Boolean, default: true },
      allowEmployeeDispute: { type: Boolean, default: true },
      autoCloseAfterAcknowledgment: { type: Boolean, default: true }
    },

    // Review Process Settings
    questionSelectionMode: {
      type: String,
      enum: ["manual", "automated", "hybrid"], // Manual: Admin picks, Automated: Algorithm picks, Hybrid: Algorithm + Admin edit
      default: "manual"
    },

    // Anonymity Settings
    anonymity: {
      peerReviewsAnonymousToEmployee: { type: Boolean, default: true },
      peerReviewsAnonymousToManager: { type: Boolean, default: false },
    },

    // Default Timeline (days allowed for each stage)
    defaultTimeline: {
      selfReviewDuration: { type: Number, default: 7 },
      managerReviewDuration: { type: Number, default: 7 },
      peerReviewDuration: { type: Number, default: 5 },
      acknowledgmentDuration: { type: Number, default: 3 }
    },

    // Legacy fields (kept for backward compatibility if needed, or remove if unused)
    reviewType: { 
      type: String, 
      enum: ["traditional", "collaborative", "multi_rater", "full_circle"], 
      default: "traditional" 
    },
    assignmentRules: [{ type: String }],
    minPeerReviewsRequired: { type: Number, default: 0 },
    weightageThresholds: {
      self: { type: Number, default: 0 },
      peers: { type: Number, default: 0 },
      supervisor: { type: Number, default: 0 },
      others: { type: Number, default: 0 },
    },

    updatedBy: { type: Schema.Types.ObjectId, ref: "userModel" },
  },
  { timestamps: true }
);

const ReviewSetting = mongoose.model("ReviewSetting", ReviewSettingSchema);
module.exports = { ReviewSetting };
