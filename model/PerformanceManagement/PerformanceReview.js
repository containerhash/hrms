const mongoose = require("mongoose");
const { Schema } = mongoose;

// Enums
const ReviewStatus = {
  DRAFT: "draft",
  SELF_EVALUATION: "self_evaluation",
  UNDER_REVIEW: "under_review",
  MANAGER_REVIEW: "manager_review",
  PEER_REVIEW: "peer_review",
  HR_REVIEW: "hr_review",
  AWAITING_ACKNOWLEDGMENT: "awaiting_acknowledgment",
  DISPUTED: "disputed",
  COMPLETED: "completed",
  CLOSED: "closed",
  CANCELLED: "cancelled",
  ARCHIVED: "archived"
};

const ReviewerType = {
  SELF: "self",
  MANAGER: "manager",
  PEER: "peer",
  DIRECT_REPORT: "direct_report",
  HR: "hr",
  CUSTOM: "custom"
};

const FeedbackStatus = {
  PENDING: "pending",
  IN_PROGRESS: "in_progress",
  SUBMITTED: "submitted",
  OVERDUE: "overdue",
  DRAFT: "draft"
};

const ReviewType = {
  TRADITIONAL: "traditional",
  COLLABORATIVE: "collaborative",
  MULTI_RATER: "multi_rater",
  FULL_CIRCLE: "full_circle",
  PERFORMANCE: "performance",
  PROBATION: "probation",
  GENERAL: "general"
};

const RatingScale = [1, 2, 3, 4, 5];

const RatingLabel = {
  1: "Needs Improvement",
  2: "Developing",
  3: "Meets Expectations",
  4: "Exceeds Expectations",
  5: "Outstanding"
};

// Schemas
const GoalSchema = new Schema({
  title: {
    type: String,
    required: true,
    trim: true
  },
  description: {
    type: String,
    trim: true
  },
  category: {
    type: Schema.Types.ObjectId,
    ref: "ObjectiveCategory"
  },
  weightage: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  target: {
    type: String,
    trim: true
  },
  progress: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  status: {
    type: String,
    enum: ["not_started", "in_progress", "completed", "at_risk", "on_hold"],
    default: "not_started"
  },
  keyResults: [{
    description: String,
    target: String,
    current: String,
    status: {
      type: String,
      enum: ["not_started", "in_progress", "completed", "at_risk"],
      default: "not_started"
    }
  }],
  comments: [{
    comment: {
      type: String,
      trim: true,
      required: true
    },
    commentedBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel",
      required: true
    },
    role: {
      type: String,
      enum: Object.values(ReviewerType),
      required: true
    },
    isPrivate: {
      type: Boolean,
      default: false
    },
    metadata: {
      type: Map,
      of: Schema.Types.Mixed
    },
    editedAt: Date
  }],
  ratings: [{
    rating: {
      type: Number,
      min: 1,
      max: 5,
      required: true
    },
    comment: String,
    reviewer: {
      type: Schema.Types.ObjectId,
      ref: "userModel",
      required: true
    },
    reviewerType: {
      type: String,
      enum: Object.values(ReviewerType),
      required: true
    },
    submittedAt: {
      type: Date,
      default: Date.now
    }
  }],
  metadata: {
    type: Map,
    of: Schema.Types.Mixed
  }
}, { _id: false });

const CompetencyRatingSchema = new Schema({
  competency: {
    type: String,
    required: true,
    trim: true
  },
  category: {
    type: String,
    trim: true
  },
  description: {
    type: String,
    trim: true
  },
  rating: {
    value: {
      type: Number,
      min: 1,
      max: 5
    },
    label: {
      type: String,
      enum: Object.values(RatingLabel)
    },
    reviewer: {
      type: Schema.Types.ObjectId,
      ref: "userModel"
    },
    reviewerType: {
      type: String,
      enum: Object.values(ReviewerType)
    },
    submittedAt: Date
  },
  comments: [{
    comment: {
      type: String,
      trim: true,
      required: true
    },
    commentedBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel",
      required: true
    },
    role: {
      type: String,
      enum: Object.values(ReviewerType),
      required: true
    },
    isPrivate: {
      type: Boolean,
      default: false
    },
    metadata: {
      type: Map,
      of: Schema.Types.Mixed
    },
    editedAt: Date
  }],
  evidence: [{
    type: {
      type: String,
      enum: ["link", "file", "text"],
      required: true
    },
    value: {
      type: String,
      required: true
    },
    description: String,
    addedBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel"
    },
    addedAt: {
      type: Date,
      default: Date.now
    }
  }],
  metadata: {
    type: Map,
    of: Schema.Types.Mixed
  }
}, { _id: false });

const ReviewerSchema = new Schema({
  reviewer: {
    type: Schema.Types.ObjectId,
    ref: "userModel",
    required: true
  },
  reviewerType: {
    type: String,
    enum: Object.values(ReviewerType),
    required: true
  },
  status: {
    type: String,
    enum: Object.values(FeedbackStatus),
    default: FeedbackStatus.PENDING
  },
  requestedAt: {
    type: Date,
    default: Date.now
  },
  submittedAt: Date,
  dueDate: Date,
  isRequired: {
    type: Boolean,
    default: true
  },
  weightage: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  overallRating: {
    type: Number,
    min: 1,
    max: 10
  },
  reviewerComments: {
    type: String,
    trim: true
  },
  metadata: {
    type: Map,
    of: Schema.Types.Mixed
  }
}, { _id: false });

const FeedbackQuestionSchema = new Schema({
  question: {
    type: String,
    required: true,
    trim: true
  },
  description: String,
  type: {
    type: String,
    enum: ["text", "rating", "multiple_choice", "yes_no", "scale"],
    default: "text"
  },
  required: {
    type: Boolean,
    default: false
  },
  options: [String],
  minRating: {
    type: Number,
    default: 1
  },
  maxRating: {
    type: Number,
    default: 5
  },
  weightage: {
    type: Number,
    min: 0,
    max: 100,
    default: 0
  },
  category: String,
  questionId: {
    type: Schema.Types.ObjectId,
    ref: "QuestionBank"
  },
  targetAudience: {
    type: String,
    enum: ["self", "peer", "manager", "360_degree", "all"],
    default: "all"
  },
  metadata: {
    type: Map,
    of: Schema.Types.Mixed
  }
});

const FeedbackResponseSchema = new Schema({
  questionId: {
    type: Schema.Types.ObjectId,
    required: true
  },
  response: Schema.Types.Mixed,
  submittedBy: {
    type: Schema.Types.ObjectId,
    ref: "userModel"
  },
  submittedAt: {
    type: Date,
    default: Date.now
  },
  metadata: {
    type: Map,
    of: Schema.Types.Mixed
  }
}, { _id: false });

const PerformanceReviewSchema = new Schema({
  // Core review information
  title: {
    type: String,
    required: true,
    trim: true
  },
  description: String,
  employee: {
    type: Schema.Types.ObjectId,
    ref: "Employee",
    required: true,
    index: true
  },
  reviewType: {
    type: String,
    enum: Object.values(ReviewType),
    required: true,
    index: true
  },
  template: {
    type: Schema.Types.ObjectId,
    ref: "QuestionTemplate"
  },

  // Review period and timeline
  reviewPeriod: {
    startDate: {
      type: Date,
      required: true,
      index: true
    },
    endDate: {
      type: Date,
      required: true,
      index: true
    },
    selfEvaluationDue: Date,
    managerReviewDue: Date,
    hrReviewDue: Date,
    overallDue: Date
  },

  // Link to Review Cycle
  reviewCycleId: {
    type: Schema.Types.ObjectId,
    ref: "ReviewCycle",
    index: true
  },
  cycleOrder: {
    type: Number,
    index: true
  },

  // Reviewers and participants
  primaryReviewer: {
    type: Schema.Types.ObjectId,
    ref: "userModel",
    required: true
  },
  secondaryReviewers: [{
    type: Schema.Types.ObjectId,
    ref: "userModel"
  }],
  reviewers: [ReviewerSchema],

  // Review content
  goals: [GoalSchema],
  competencies: [CompetencyRatingSchema],
  customSections: [{
    title: String,
    description: String,
    content: Schema.Types.Mixed
  }],

  // Feedback and ratings
  feedbackQuestions: [FeedbackQuestionSchema],
  feedbackResponses: [FeedbackResponseSchema],

  // Overall evaluation
  strengths: [{
    description: String,
    evidence: String,
    addedBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel"
    }
  }],
  areasForImprovement: [{
    description: String,
    actionPlan: String,
    timeline: Date,
    addedBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel"
    }
  }],

  // Ratings
  overallRating: {
    score: {
      type: Number,
      min: 1,
      max: 10
    },
    label: {
      type: String,
      enum: Object.values(RatingLabel)
    },
    calculatedScore: Number,
    finalScore: Number,
    calibrationAdjustment: Number,
    calibrationNotes: String,
    calibratedBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel"
    },
    calibratedAt: Date
  },

  // Comments and notes
  employeeComments: {
    type: String,
    trim: true
  },
  managerComments: {
    type: String,
    trim: true
  },
  hrComments: {
    type: String,
    trim: true
  },
  privateNotes: {
    type: String,
    trim: true
  },

  // Status and workflow
  status: {
    type: String,
    enum: Object.values(ReviewStatus),
    default: ReviewStatus.DRAFT,
    index: true
  },
  isFinalized: {
    type: Boolean,
    default: false,
    index: true
  },
  isCalibrated: {
    type: Boolean,
    default: false
  },

  // Dates
  nextReviewDate: Date,
  lastReminderSent: Date,

  // Audit and metadata
  version: {
    type: Number,
    default: 1
  },
  metadata: {
    type: Map,
    of: Schema.Types.Mixed
  },

  // System fields
  createdBy: {
    type: Schema.Types.ObjectId,
    ref: "userModel",
    required: true
  },
  updatedBy: {
    type: Schema.Types.ObjectId,
    ref: "userModel"
  },
  approvedBy: {
    type: Schema.Types.ObjectId,
    ref: "userModel"
  },
  approvedAt: Date,

  // Soft delete
  isArchived: {
    type: Boolean,
    default: false,
    index: true
  },
  archivedAt: Date,
  archivedBy: {
    type: Schema.Types.ObjectId,
    ref: "userModel"
  },
  archiveReason: String,

  // Acknowledgment workflow
  acknowledgment: {
    status: {
      type: String,
      enum: ["pending", "accepted", "disputed"],
      default: "pending"
    },
    acknowledgedAt: Date,
    acknowledgedBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel"
    },
    employeeSignature: String,
    disputeReason: String,
    disputedAt: Date,
    disputeResolution: String,
    resolvedAt: Date,
    resolvedBy: {
      type: Schema.Types.ObjectId,
      ref: "userModel"
    }
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes for better query performance
PerformanceReviewSchema.index({ employee: 1, status: 1 });
PerformanceReviewSchema.index({ primaryReviewer: 1, status: 1 });
PerformanceReviewSchema.index({ 'reviewers.reviewer': 1, 'reviewers.status': 1 });
PerformanceReviewSchema.index({ reviewType: 1, 'reviewPeriod.startDate': 1, 'reviewPeriod.endDate': 1 });
PerformanceReviewSchema.index({ status: 1, 'reviewPeriod.endDate': 1 });
PerformanceReviewSchema.index({ isArchived: 1, status: 1 });

// Text index for search
PerformanceReviewSchema.index({
  'title': 'text',
  'description': 'text',
  'employeeComments': 'text',
  'managerComments': 'text',
  'hrComments': 'text'
}, {
  weights: {
    'title': 10,
    'description': 5,
    'employeeComments': 3,
    'managerComments': 3,
    'hrComments': 3
  },
  name: 'performance_review_text_search'
});

// Virtual for review period duration in days
PerformanceReviewSchema.virtual('durationInDays').get(function () {
  if (!this.reviewPeriod?.startDate || !this.reviewPeriod?.endDate) return 0;
  const diffTime = Math.abs(new Date(this.reviewPeriod.endDate) - new Date(this.reviewPeriod.startDate));
  return Math.ceil(diffTime / (1000 * 60 * 60 * 24));
});

// Virtual for progress calculation
PerformanceReviewSchema.virtual('progress').get(function () {
  if (this.status === ReviewStatus.COMPLETED || this.status === ReviewStatus.CLOSED) return 100;
  if (this.status === ReviewStatus.DRAFT) return 0;

  const requiredReviewers = this.reviewers.filter(r => r.isRequired);
  if (requiredReviewers.length === 0) return 0;

  const submittedCount = requiredReviewers.filter(r => r.status === FeedbackStatus.SUBMITTED).length;
  return Math.round((submittedCount / requiredReviewers.length) * 100);
});

// Pre-save hook to handle status changes and other business logic
PerformanceReviewSchema.pre('save', async function (next) {
  // Set default title if not provided
  if (!this.title) {
    this.title = `${this.reviewType.charAt(0).toUpperCase() + this.reviewType.slice(1)} Review - ${new Date(this.reviewPeriod.startDate).getFullYear()}`;
  }

  // Handle status transitions
  if (this.isModified('status') && this.status === ReviewStatus.COMPLETED) {
    this.completedAt = new Date();
    this.isFinalized = true;

    // Trigger competency status calculation
    try {
      const CompetencyStatusService = require("../../services/CompetencyStatusService");
      const { Employee } = require("../../model/Employee/Employee");

      // Get employee details
      const employee = await Employee.findById(this.employee).populate('designation');
      if (!employee) {
        console.warn('Employee not found for competency status update');
        return next();
      }

      // Calculate competency status from this review
      const competencyStatuses = await CompetencyStatusService.calculateCompetencyStatus(
        this.employee.toString(),
        this.feedbackResponses || [],
        employee.designation?._id?.toString(),
        employee.designationLevel
      );

      // Update competency records
      await CompetencyStatusService.updateCompetencyStatus(
        this.employee.toString(),
        competencyStatuses
      );

      // Update current status on competencies
      const { Competencies } = require("../../model/competencies");
      for (const compStatus of competencyStatuses) {
        await Competencies.findByIdAndUpdate(compStatus.id, {
          currentStatus: compStatus.status,
          currentLevel: compStatus.level,
          lastStatusUpdate: new Date()
        });
      }

      console.log(`Competency status updated for employee ${this.employee} from review ${this._id}`);
    } catch (error) {
      console.error('Failed to update competency status:', error);
      // Don't block the review save, just log the error
    }
  }

  // Update timestamps for audit
  if (this.isNew) {
    this.createdAt = new Date();
  }
  this.updatedAt = new Date();

  next();
});

// Static method to find active reviews for an employee
PerformanceReviewSchema.statics.findActiveReviews = function (employeeId, options = {}) {
  const { limit = 10, skip = 0, sort = { 'reviewPeriod.endDate': -1 } } = options;

  return this.find({
    employee: employeeId,
    isArchived: false,
    status: { $nin: [ReviewStatus.ARCHIVED, ReviewStatus.DRAFT] }
  })
    .sort(sort)
    .limit(parseInt(limit))
    .skip(parseInt(skip))
    .populate('employee', 'employeeName email')
    .populate('primaryReviewer', 'employeeName email')
    .lean();
};

// Static method to find reviews requiring action by a user
PerformanceReviewSchema.statics.findPendingReviews = function (userId, options = {}) {
  const { limit = 10, skip = 0, sort = { 'reviewPeriod.endDate': 1 } } = options;

  return this.find({
    $or: [
      { primaryReviewer: userId, status: ReviewStatus.MANAGER_REVIEW },
      { 'reviewers.reviewer': userId, 'reviewers.status': FeedbackStatus.PENDING }
    ],
    isArchived: false,
    status: { $nin: [ReviewStatus.COMPLETED, ReviewStatus.CANCELLED, ReviewStatus.ARCHIVED, ReviewStatus.DRAFT] }
  })
    .sort(sort)
    .limit(parseInt(limit))
    .skip(parseInt(skip))
    .populate('employee', 'employeeName email')
    .populate('primaryReviewer', 'employeeName email')
    .lean();
};

// Method to add a reviewer
PerformanceReviewSchema.methods.addReviewer = function (userId, type, options = {}) {
  if (!Object.values(ReviewerType).includes(type)) {
    throw new Error('Invalid reviewer type');
  }

  const existingIndex = this.reviewers.findIndex(r => r.reviewer.equals(userId) && r.reviewerType === type);

  if (existingIndex >= 0) {
    // Update existing reviewer
    this.reviewers[existingIndex] = {
      ...this.reviewers[existingIndex].toObject(),
      ...options,
      status: FeedbackStatus.PENDING,
      requestedAt: new Date()
    };
  } else {
    // Add new reviewer
    this.reviewers.push({
      reviewer: userId,
      reviewerType: type,
      status: FeedbackStatus.PENDING,
      requestedAt: new Date(),
      ...options
    });
  }

  return this.save();
};

// Method to submit feedback
PerformanceReviewSchema.methods.submitFeedback = async function (userId, feedback) {
  const userIdStr = userId.toString();
  const isDraft = feedback.isDraft === true;

  // 1. Find the reviewer entry by index to ensure direct mutation works
  let reviewerIndex = this.reviewers.findIndex(r => {
    const id = r.reviewer?._id || r.reviewer;
    return id?.toString() === userIdStr;
  });

  // Fallback for self-reviewer missing from array
  if (reviewerIndex === -1) {
    const Employee = mongoose.model("Employee");
    const employeeRecord = await Employee.findById(this.employee);
    const userModel = mongoose.model("userModel");
    const user = await userModel.findById(userId);

    if (employeeRecord && user && employeeRecord.email === user.email) {
      this.reviewers.push({
        reviewer: userId,
        reviewerType: ReviewerType.SELF,
        status: FeedbackStatus.PENDING,
        requestedAt: new Date(),
        isRequired: true,
        weightage: 0
      });
      this.markModified('reviewers');
      reviewerIndex = this.reviewers.length - 1;
    }
  }

  if (reviewerIndex === -1) {
    throw new Error('Not authorized to submit feedback for this review');
  }

  const reviewer = this.reviewers[reviewerIndex];

  // 2. Update Reviewer Status
  reviewer.status = isDraft ? FeedbackStatus.DRAFT : FeedbackStatus.SUBMITTED;
  reviewer.submittedAt = isDraft ? null : new Date();
  this.markModified(`reviewers.${reviewerIndex}`);

  // 3. Process Per-Question Responses
  if (feedback.responses && Array.isArray(feedback.responses)) {
    feedback.responses.forEach(response => {
      if (!response.questionId || response.questionId === "undefined") return;

      const existingIndex = this.feedbackResponses.findIndex(
        r => r.questionId?.toString() === response.questionId?.toString() && r.submittedBy?.toString() === userIdStr
      );

      const responseData = {
        ...response,
        submittedBy: userId,
        submittedAt: new Date()
      };

      if (existingIndex >= 0) {
        this.feedbackResponses[existingIndex] = responseData;
      } else {
        this.feedbackResponses.push(responseData);
      }
    });
    this.markModified('feedbackResponses');
  }

  // 4. Process Overall Rating and Comments
  if (feedback.overallRating !== undefined && feedback.overallRating !== null) {
    const ratingValue = Number(feedback.overallRating);
    if (!isNaN(ratingValue)) {
      // Store in explicit field (available during draft and submission)
      reviewer.overallRating = ratingValue;

      // Also store in metadata for redundancy
      if (!reviewer.metadata) reviewer.metadata = new Map();
      reviewer.metadata.set('overallRating', ratingValue);
      this.markModified(`reviewers.${reviewerIndex}`);

      // 5. Update Top-Level Statistics (ONLY on final submit)
      if (!isDraft) {
        // If manager, also set top-level overallRating (primary system-wide rating)
        if (reviewer.reviewerType === ReviewerType.MANAGER) {
          this.overallRating = this.overallRating || {};
          this.overallRating.score = ratingValue;
          this.markModified('overallRating');
        }
      }
    }
  }

  if (feedback.comments !== undefined && feedback.comments !== null) {
    const trimmedComments = String(feedback.comments).trim();

    // Store in explicit field
    reviewer.reviewerComments = trimmedComments;

    // Also store in metadata for redundancy
    if (!reviewer.metadata) reviewer.metadata = new Map();
    reviewer.metadata.set('comments', trimmedComments);
    this.markModified(`reviewers.${reviewerIndex}`);

    // 6. Update Top-Level Comment Fields (ONLY on final submit)
    if (!isDraft) {
      if (reviewer.reviewerType === ReviewerType.SELF) {
        this.employeeComments = trimmedComments;
        this.markModified('employeeComments');
      } else if (reviewer.reviewerType === ReviewerType.MANAGER) {
        this.managerComments = trimmedComments;
        this.markModified('managerComments');
      } else if (reviewer.reviewerType === ReviewerType.HR) {
        this.hrComments = trimmedComments;
        this.markModified('hrComments');
      }
    }
  }

  // 5. Update overall review status based on workflow rules
  if (!isDraft) {
    // Get overall requirement status
    const requireSelf = this.reviewers.some(r => r.reviewerType === ReviewerType.SELF && r.isRequired);
    const allSelfSubmitted = this.reviewers.filter(r => r.reviewerType === ReviewerType.SELF && r.isRequired).every(r => r.status === FeedbackStatus.SUBMITTED);
    
    const managerReviewers = this.reviewers.filter(r => (r.reviewerType === ReviewerType.MANAGER || r.reviewerType === "supervisor" || r.reviewerType === ReviewerType.HR) && r.isRequired);
    const allManagersSubmitted = managerReviewers.length === 0 || managerReviewers.every(r => r.status === FeedbackStatus.SUBMITTED);
    
    const peerReviewers = this.reviewers.filter(r => r.reviewerType === ReviewerType.PEER && r.isRequired);
    const allPeersSubmitted = peerReviewers.length === 0 || peerReviewers.every(r => r.status === FeedbackStatus.SUBMITTED);

    // Sequence-aware or Concurrent status transitions
    const allRequiredSubmitted = this.reviewers.filter(r => r.isRequired).every(r => r.status === FeedbackStatus.SUBMITTED);
    
    if (this.status === ReviewStatus.UNDER_REVIEW) {
      if (allRequiredSubmitted) {
        this.status = ReviewStatus.COMPLETED;
      }
    } else if (this.status === ReviewStatus.DRAFT || this.status === ReviewStatus.SELF_EVALUATION) {
       if (allSelfSubmitted || !requireSelf) {
         this.status = ReviewStatus.MANAGER_REVIEW;
       }
    } else if (this.status === ReviewStatus.MANAGER_REVIEW) {
       if (allManagersSubmitted) {
         this.status = peerReviewers.length > 0 ? ReviewStatus.PEER_REVIEW : ReviewStatus.COMPLETED;
       }
    } else if (this.status === ReviewStatus.PEER_REVIEW) {
       if (allPeersSubmitted) {
         this.status = ReviewStatus.COMPLETED;
       }
    } else {
       if (allRequiredSubmitted) this.status = ReviewStatus.COMPLETED;
    }
  }
  this.markModified('status');

  // 7. Calculate weighted average overall rating when review is being completed or has ratings
  if (!isDraft) {
    let weightedSum = 0;
    let totalWeightage = 0;

    this.reviewers.forEach(rev => {
      // ONLY include submitted ratings in the final average
      if (rev.status === FeedbackStatus.SUBMITTED) {
        // Use the explicit field first, fallback to metadata
        const revRating = rev.overallRating || rev.metadata?.get?.('overallRating');
        if (revRating && rev.weightage > 0) {
          weightedSum += Number(revRating) * (rev.weightage / 100);
          totalWeightage += rev.weightage;
        }
      }
    });

    if (totalWeightage > 0) {
      this.overallRating = this.overallRating || {};
      this.overallRating.calculatedScore = parseFloat((weightedSum / (totalWeightage / 100)).toFixed(2));
      // If no manual finalScore set, use calculatedScore
      if (!this.overallRating.finalScore) {
        this.overallRating.finalScore = this.overallRating.calculatedScore;
      }
      this.markModified('overallRating');
    }
  }

  await this.save();

  // Return a clean response object
  const response = {
    success: true,
    message: isDraft ? "Draft saved successfully" : "Review submitted successfully"
  };

  return response;
};

// Method to acknowledge a review (accept or dispute)
PerformanceReviewSchema.methods.acknowledgeReview = async function (userId, acknowledgmentData) {
  const { status, disputeReason, signature } = acknowledgmentData;

  // Validate the review is in awaiting acknowledgment state
  if (this.status !== ReviewStatus.AWAITING_ACKNOWLEDGMENT && this.status !== ReviewStatus.COMPLETED) {
    throw new Error('Review is not ready for acknowledgment');
  }

  // Verify the user is the employee being reviewed
  const Employee = mongoose.model("Employee");
  const employeeRecord = await Employee.findById(this.employee);
  const userModel = mongoose.model("userModel");
  const user = await userModel.findById(userId);

  if (!employeeRecord || !user || employeeRecord.email !== user.email) {
    throw new Error('Only the employee being reviewed can acknowledge the review');
  }

  if (status === 'accepted') {
    this.acknowledgment = {
      status: 'accepted',
      acknowledgedAt: new Date(),
      acknowledgedBy: userId,
      employeeSignature: signature || 'Acknowledged'
    };
    this.status = ReviewStatus.CLOSED;
  } else if (status === 'disputed') {
    if (!disputeReason) {
      throw new Error('Dispute reason is required');
    }
    this.acknowledgment = {
      status: 'disputed',
      disputeReason: disputeReason,
      disputedAt: new Date(),
      acknowledgedBy: userId
    };
    this.status = ReviewStatus.DISPUTED;
  } else {
    throw new Error('Invalid acknowledgment status');
  }

  return this.save();
};

// Method to resolve a dispute and re-submit for acknowledgment
PerformanceReviewSchema.methods.resolveDispute = async function (userId, resolutionData) {
  const { resolution, resubmitForAcknowledgment } = resolutionData;

  if (this.status !== ReviewStatus.DISPUTED) {
    throw new Error('Review is not in disputed state');
  }

  this.acknowledgment.disputeResolution = resolution;
  this.acknowledgment.resolvedAt = new Date();
  this.acknowledgment.resolvedBy = userId;

  if (resubmitForAcknowledgment) {
    // Reset acknowledgment status and re-open for employee acknowledgment
    this.acknowledgment.status = 'pending';
    this.status = ReviewStatus.AWAITING_ACKNOWLEDGMENT;
  } else {
    // Force close the review
    this.acknowledgment.status = 'accepted';
    this.status = ReviewStatus.CLOSED;
  }

  return this.save();
};

// Method to transition to awaiting acknowledgment
PerformanceReviewSchema.methods.markForAcknowledgment = async function (userId) {
  if (this.status === ReviewStatus.COMPLETED ||
    this.status === ReviewStatus.MANAGER_REVIEW ||
    this.status === ReviewStatus.HR_REVIEW) {
    this.status = ReviewStatus.AWAITING_ACKNOWLEDGMENT;
    this.acknowledgment = {
      status: 'pending'
    };
    this.updatedBy = userId;
    return this.save();
  }
  throw new Error('Review cannot be marked for acknowledgment in current state');
};

// Create and export the model
const PerformanceReview = mongoose.model("PerformanceReview", PerformanceReviewSchema);

module.exports = {
  PerformanceReview,
  ReviewStatus,
  ReviewType,
  RatingScale,
  RatingLabel,
  ReviewerType,
  FeedbackStatus
};
