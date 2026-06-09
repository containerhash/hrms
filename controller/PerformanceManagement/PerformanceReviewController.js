const mongoose = require("mongoose");
const { PerformanceReview, ReviewStatus, FeedbackStatus, ReviewerType } = require("../../model/PerformanceManagement/PerformanceReview");
const { QuestionTemplate } = require("../../model/PerformanceManagement/QuestionTemplate");
const { ReviewCycle } = require("../../model/PerformanceManagement/ReviewCycle");
const { Employee } = require("../../model/Employee/Employee");
const { EmployeeHistory, EventType } = require("../../model/Employee/EmployeeHistory");
const userModel = require("../../model/Users/userModals");
const { ReviewSetting } = require("../../model/PerformanceManagement/Settings/ReviewSetting");
const QuestionBank = require("../../model/PerformanceManagement/QuestionBank");
const { changeToNepaliDate, formatDateYYYYMMDD } = require("../../Utils/dateUtils");
const Logger = require("./../../../logger")("PerformanceReviewController.js");

class PerformanceReviewController {
  // --- Template Management ---

  static async createTemplate(req, res) {
    try {
      // Import the proper controller to use its logic
      const QuestionTemplateController = require("./QuestionTemplateController");

      // Delegate to the proper controller which has validation and question generation
      return QuestionTemplateController.createQuestionTemplate(req, res);
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to create template", error: error.message });
    }
  }

  static async getTemplates(req, res) {
    try {
      const templates = await QuestionTemplate.find({ createdBy: req.user?._id })
        .populate('createdBy', 'firstName lastName email')
        .sort({ createdAt: -1 });
      res.status(200).json({ success: true, data: templates });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch templates", error: error.message });
    }
  }

  static async updateTemplate(req, res) {
    try {
      const { templateId } = req.params;
      const template = await QuestionTemplate.findByIdAndUpdate(
        templateId,
        { ...req.body, updatedBy: req.user?._id },
        { new: true }
      );
      res.status(200).json({ success: true, message: "Template updated successfully", data: template });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to update template", error: error.message });
    }
  }

  static async deleteTemplate(req, res) {
    try {
      const { templateId } = req.params;
      await QuestionTemplate.findByIdAndDelete(templateId);
      res.status(200).json({ success: true, message: "Template deleted successfully" });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to delete template", error: error.message });
    }
  }

  // --- Settings ---

  static async getSettings(req, res) {
    try {
      // Return empty settings for now - this will be handled by PerformanceSettingController
      res.status(200).json({
        success: true,
        message: "Settings fetched successfully",
        settings: {
          workflow: {
            requireSelfReview: true,
            requireManagerReview: true,
            requirePeerReview: false,
            requireHrReview: false,
            defaultTimeline: {
              selfReviewDuration: 7,
              managerReviewDuration: 7,
              peerReviewDuration: 7,
              acknowledgmentDuration: 3,
            },
            questionSelectionMode: 'manual',
          },
          assignment: {
            assignmentRules: ['self', 'supervisor'],
            minPeerReviewsRequired: 1,
            weightageThresholds: {
              self: 65,
              peers: 65,
              supervisor: 65,
            },
          }
        }
      });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch settings", error: error.message });
    }
  }

  static async updateSettings(req, res) {
    try {
      // Settings should be updated via PerformanceSettingController
      res.status(200).json({
        success: true,
        message: "Settings should be updated via Performance Settings API"
      });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to update settings", error: error.message });
    }
  }

  // --- Review Assignment ---

  static async assignReviews(req, res) {
    try {
      const { templateId, employeeIds, reviewerIds, reviewType, reviewPeriod, cycleId, cycleOrder, deadline } = req.body;

      // Fetch template with fully populated questions and categories
      const template = await QuestionTemplate.findById(templateId)
        .populate('questions.questionBankId');

      if (!template) throw new Error("Question Template not found");

      // Ensure competency categories are populated if needed
      await template.populate('questions.questionBankId.competencyCategory');

      // Resolve Cycle Info
      let finalDeadline = deadline ? new Date(deadline) : null;
      let finalReviewPeriod = reviewPeriod || {};

      if (cycleId && typeof cycleId === 'string' && cycleId.includes('_')) {
        const [cId, cOrder] = cycleId.split('_');
        const reviewCycle = await ReviewCycle.findById(cId);
        if (reviewCycle) {
          const subCycle = reviewCycle.cycles.find(c => c.order === parseInt(cOrder || cycleOrder));
          if (subCycle) {
            if (!finalDeadline) finalDeadline = new Date(subCycle.deadline);
            if (!finalReviewPeriod.startDate) finalReviewPeriod.startDate = subCycle.startDate;
            if (!finalReviewPeriod.endDate) finalReviewPeriod.endDate = subCycle.endDate;
          }
        }
      } else if (cycleId) {
        // Handle case where cycleId is just an ID or already an ObjectId
        const reviewCycle = await ReviewCycle.findById(cycleId);
        if (reviewCycle) {
          const subCycle = reviewCycle.cycles.find(c => c.order === parseInt(cycleOrder || 1));
          if (subCycle) {
            if (!finalDeadline) finalDeadline = new Date(subCycle.deadline);
            if (!finalReviewPeriod.startDate) finalReviewPeriod.startDate = subCycle.startDate;
            if (!finalReviewPeriod.endDate) finalReviewPeriod.endDate = subCycle.endDate;
          }
        }
      }

      // Default review period if still missing
      if (!finalReviewPeriod.startDate) finalReviewPeriod.startDate = new Date();
      if (!finalReviewPeriod.endDate) {
        const end = new Date(finalReviewPeriod.startDate);
        end.setMonth(end.getMonth() + 3);
        finalReviewPeriod.endDate = end;
      }
      if (!finalDeadline) {
        finalDeadline = new Date(finalReviewPeriod.endDate);
      }

      // Fetch Global Review Settings
      const settings = await ReviewSetting.findOne().sort({ createdAt: -1 });
      const workflow = settings?.workflow || { requireSelfReview: true };
      const questionSelectionMode = settings?.questionSelectionMode || template.questionSelection || "manual";

      // Convert employee IDs to user IDs for reviewers - MAINTAINING ORDER
      const reviewerEmployees = await Employee.find({ _id: { $in: reviewerIds } });

      // Create a map for quick lookup by employee ID string
      const employeeMap = {};
      reviewerEmployees.forEach(emp => {
        employeeMap[emp._id.toString()] = emp;
      });

      const reviewerEmails = reviewerEmployees.map(emp => emp.email);
      const reviewerUsers = await userModel.find({ email: { $in: reviewerEmails } });

      const emailToUserIdMap = {};
      reviewerUsers.forEach(user => {
        emailToUserIdMap[user.email] = user._id;
      });

      // Map back to original reviewerIds order
      const reviewerUserIds = reviewerIds.map(id => {
        const emp = employeeMap[id.toString()];
        if (!emp) return null;
        const userId = emailToUserIdMap[emp.email];
        return userId;
      }).filter(id => id);

      // Map questions from template
      const templateQuestions = (template.questions || []).map(q => {
        const qb = q.questionBankId;

        // If QB is populated, use its data. If not, fallback to denormalized data in the template
        const questionText = (qb && typeof qb === 'object') ? qb.question : q.question;
        const qType = (qb && typeof qb === 'object') ? (qb.questionType || "text") : (q.questionType || "text");
        const qId = (qb && typeof qb === 'object') ? qb._id : (q.questionBankId || q._id);

        if (!questionText) return null;

        return {
          question: questionText,
          description: (qb && typeof qb === 'object') ? qb.description : "",
          type: qType,
          required: q.isRequired || false,
          options: (qb && typeof qb === 'object') ? (qb.options || []) : [],
          minRating: (qb && typeof qb === 'object') ? (qb.minRating || 1) : 1,
          maxRating: (qb && typeof qb === 'object') ? (qb.maxRating || 5) : 5,
          weightage: q.weightage || 0,
          category: (qb && typeof qb === 'object' && qb.competencyCategory) ? (qb.competencyCategory.title || "General") : (q.competencyCategoryTitle || "General"),
          questionId: qId,
          targetAudience: (qb && typeof qb === 'object') ? (qb.targetAudience || q.targetAudience || "all") : (q.targetAudience || "all")
        };
      }).filter(q => q !== null);

      const reviews = [];

      for (const empId of employeeIds) {
        let finalQuestions = [...templateQuestions];

        const employeeRecord = await Employee.findById(empId);
        if (!employeeRecord) continue;

        const employeeUser = await userModel.findOne({ email: employeeRecord.email });

        // Handle Automated/Hybrid Question Selection
        if (questionSelectionMode === "automated" || questionSelectionMode === "hybrid") {
          const [cId, cOrder] = cycleId.split('_');
          const cycleInfo = {
            reviewCycleId: cId,
            cycleOrder: parseInt(cOrder || cycleOrder || 1),
            bsYear: template.bsYear || new Date().getFullYear(),
            designation: template.designation,
            designationLevel: employeeRecord.designationLevel, // Pass level for better filtering
            targetAudience: template.targetAudience || "all"
          };

          // CRITICAL: If the template already has questions saved (from creation or refresh), 
          // use those instead of regenerating. This ensures consistency with the admin's preview.
          let generatedQuestions = [];
          if (template.questions && template.questions.length > 0) {
            generatedQuestions = template.questions;
          } else {
            generatedQuestions = await QuestionTemplate.generateQuestions(template, cycleInfo);
          }

          // Populate generating questions for assignment
          const autoQuestions = await Promise.all(generatedQuestions.map(async (gq) => {
            const qId = (gq.questionBankId?._id || gq.questionBankId || gq._id)?.toString();
            const qb = await QuestionBank.findById(qId).populate('competencyCategory');

            if (!qb) {
              // Fallback to denormalized data in the template question if QB record is missing
              return {
                question: gq.question || "Performance Question",
                description: gq.description || "",
                type: gq.questionType || gq.type || "text",
                required: gq.isRequired || false,
                options: gq.options || [],
                minRating: gq.minRating || 1,
                maxRating: gq.maxRating || 5,
                weightage: gq.weightage || 0,
                category: gq.competencyCategoryTitle || "General",
                questionId: qId,
                targetAudience: gq.targetAudience || "all"
              };
            }

            return {
              question: qb.question,
              description: qb.description,
              type: qb.questionType || "text",
              required: gq.isRequired || qb.isActive || false,
              options: qb.options || [],
              minRating: qb.minRating || 1,
              maxRating: qb.maxRating || (qb.questionType === 'rating' ? 5 : (qb.questionType === 'scale' ? 10 : null)),
              weightage: gq.weightage || qb.weightage || 0,
              category: qb.competencyCategory?.title || "General",
              questionId: qb._id,
              targetAudience: gq.targetAudience || qb.targetAudience || "all"
            };
          }));

          const formattedAutoQuestions = autoQuestions.filter(q => q !== null);

          if (questionSelectionMode === "automated") {
            if (formattedAutoQuestions.length > 0) {
              finalQuestions = formattedAutoQuestions;
            } else {
              // No automated questions found, using template questions
            }
          } else {
            finalQuestions = [...finalQuestions, ...formattedAutoQuestions];
          }
        }

        // --- MAP REVIEWERS BASED ON REVIEW TYPE & WEIGHTAGE ---
        const weightages = settings?.weightageThresholds || { self: 0, peers: 0, supervisor: 0, others: 0 };
        let reviewTypeToUse = reviewType || template.reviewType || "traditional";

        // Final fallback/mapping for internal logic consistency
        if (reviewTypeToUse === "performance" || reviewTypeToUse === "general") {
          reviewTypeToUse = "traditional";
        }
        const mappedReviewers = [];

        // 1. Always add Primary Reviewer (Manager)
        if (reviewerUserIds[0]) {
          mappedReviewers.push({
            reviewer: reviewerUserIds[0].toString(),
            reviewerType: ReviewerType.MANAGER,
            status: FeedbackStatus.PENDING,
            dueDate: finalDeadline,
            isRequired: true,
            weightage: weightages.supervisor || 0
          });
        }

        // 2. Add Self Review if applicable
        const hasSelfQuestions = finalQuestions.some(q => q.targetAudience === "self");
        if ((["collaborative", "multi_rater", "full_circle"].includes(reviewTypeToUse) || hasSelfQuestions) && employeeUser) {
          mappedReviewers.push({
            reviewer: employeeUser._id,
            reviewerType: ReviewerType.SELF,
            status: FeedbackStatus.PENDING,
            dueDate: finalDeadline,
            isRequired: true,
            weightage: weightages.self || 0
          });
        }

        // 3. Add Peers and Others
        reviewerUserIds.slice(1).forEach(rId => {
          // Logic: If it's the employee's manager (already added above as primary), skip
          if (rId.toString() === reviewerUserIds[0].toString()) return;

          // Logic: If it matches the employee themselves, already handled in Self
          if (employeeUser && rId.toString() === employeeUser._id.toString()) return;

          let type = ReviewerType.PEER;
          if (reviewTypeToUse === "full_circle") {
            // In 360, we might want to distinguish between Peer and "Others" (custom/360_degree)
            // For now, let's treat non-primary, non-self as PEER unless specifically marked.
            // But if the user provided categorization in frontend, we could pass it.
            // Simplified: All others are PEER or CUSTOM in this model.
            type = ReviewerType.PEER;
          }

          mappedReviewers.push({
            reviewer: rId,
            reviewerType: type,
            status: FeedbackStatus.PENDING,
            dueDate: finalDeadline,
            isRequired: true,
            weightage: weightages.peers || 0
          });
        });

        // Concurrent Flow: Default to UNDER_REVIEW if self-evaluation is involved
        const initialStatus = mappedReviewers.some(r => r.reviewerType === ReviewerType.SELF)
          ? ReviewStatus.UNDER_REVIEW
          : ReviewStatus.MANAGER_REVIEW;

        const review = new PerformanceReview({
          title: `${template.templateName} - ${new Date().getFullYear()}`,
          employee: empId,
          template: templateId,
          reviewType: reviewTypeToUse,
          reviewPeriod: finalReviewPeriod,
          primaryReviewer: reviewerUserIds[0],
          reviewers: mappedReviewers,
          feedbackQuestions: finalQuestions,
          status: initialStatus,
          reviewCycleId: (cycleId && typeof cycleId === 'string' && cycleId.includes('_')) ? cycleId.split('_')[0] : cycleId,
          cycleOrder: cycleOrder || (cycleId && typeof cycleId === 'string' && cycleId.includes('_') ? parseInt(cycleId.split('_')[1]) : 1),
          createdBy: req.user?._id,
        });
        reviews.push(review);
      }

      const savedReviews = await PerformanceReview.insertMany(reviews);

      // Create history entries
      for (const review of savedReviews) {
        await new EmployeeHistory({
          employee: review.employee,
          eventType: EventType.REVIEW_CREATED,
          event: EventType.REVIEW_CREATED,
          effectiveDate: new Date(),
          details: { reviewId: review._id, templateName: template.name },
          initiatedBy: req.user?._id,
          status: "completed",
          searchableEffectiveDate: formatDateYYYYMMDD(new Date()),
        }).save();
      }

      res.status(201).json({ success: true, message: `${savedReviews.length} reviews assigned successfully` });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to assign reviews", error: error.message });
    }
  }

  static async updateAssignedReview(req, res) {
    try {
      const { reviewId } = req.params;
      const updates = req.body;

      const review = await PerformanceReview.findByIdAndUpdate(
        reviewId,
        { ...updates, updatedBy: req.user?._id },
        { new: true }
      );

      if (!review) {
        return res.status(404).json({ success: false, message: "Assigned review not found" });
      }

      res.status(200).json({ success: true, message: "Assigned review updated successfully", data: review });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to update assigned review", error: error.message });
    }
  }

  static async deleteAssignedReview(req, res) {
    try {
      const { reviewId } = req.params;

      const review = await PerformanceReview.findByIdAndUpdate(
        reviewId,
        { isArchived: true, updatedBy: req.user?._id },
        { new: true }
      );

      if (!review) {
        return res.status(404).json({ success: false, message: "Assigned review not found" });
      }

      // Create history entry for deletion
      await new EmployeeHistory({
        employee: review.employee,
        eventType: EventType.REVIEW_DELETED,
        event: EventType.REVIEW_DELETED, // Add the missing event field
        effectiveDate: new Date(),
        details: { reviewId, templateName: review.template?.name },
        initiatedBy: req.user?._id,
        status: "completed",
        searchableEffectiveDate: formatDateYYYYMMDD(new Date()),
      }).save();

      res.status(200).json({ success: true, message: "Assigned review deleted successfully" });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to delete assigned review", error: error.message });
    }
  }

  static async getAssignedReviews(req, res) {
    try {
      const { cycleId } = req.query;
      const filter = { isArchived: false };

      if (cycleId && cycleId !== "[object Object]" && cycleId !== "undefined" && cycleId !== "null") {
        const [id, order] = cycleId.split('_');
        if (id && order && !isNaN(parseInt(order))) {
          try {
            filter.reviewCycleId = new mongoose.Types.ObjectId(id);
            filter.cycleOrder = parseInt(order);
          } catch (e) { }
        }
      }

      const reviews = await PerformanceReview.find(filter)
        .populate({
          path: "employee",
          select: "employeeName email designation",
          populate: { path: "designation", select: "title" }
        })
        .populate("template", "templateName")
        .populate("primaryReviewer", "userName email")
        .populate("secondaryReviewers", "userName email")
        .populate("reviewers.reviewer", "userName email")
        .populate("createdBy", "userName email")
        .sort({ createdAt: -1 })
        .lean();

      // Enrichment logic: match reviewer emails to Employee names
      const rawEmails = [...new Set(reviews.flatMap(review =>
        review.reviewers?.map(rev => rev.reviewer?.email).filter(Boolean) || []
      ))];

      if (rawEmails.length > 0) {
        // Find employees using both raw and lowercase emails to be safe
        const lowerEmails = rawEmails.map(e => e.toLowerCase().trim());
        const employeesByEmail = await Employee.find(
          {
            $or: [
              { email: { $in: rawEmails } },
              { email: { $in: lowerEmails } }
            ]
          },
          { employeeName: 1, email: 1 }
        ).lean();

        const emailToEmployeeMap = employeesByEmail.reduce((acc, emp) => {
          if (emp.email) {
            acc[emp.email.toLowerCase().trim()] = emp.employeeName;
          }
          return acc;
        }, {});

        reviews.forEach(review => {
          if (review.reviewers) {
            review.reviewers.forEach(rev => {
              const email = rev.reviewer?.email?.toLowerCase().trim();
              if (email && emailToEmployeeMap[email]) {
                rev.reviewer.employeeName = emailToEmployeeMap[email];
              }
            });
          }
        });
      }

      res.status(200).json({ success: true, data: reviews });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch assigned reviews" });
    }
  }

  // --- Feedback ---

  static async getFeedbacks(req, res) {
    try {
      const items = await PerformanceReview.find({ isArchived: false })
        .populate({
          path: 'employee',
          select: 'employeeName designation department',
          populate: [
            { path: 'designation', select: 'title' },
            { path: 'department', select: 'departmentName' }
          ]
        })
        .populate("reviewers.reviewer", "userName email")
        .sort({ updatedAt: -1 })
        .lean();

      // Post-process to get employee names for reviewers
      const rawEmails = [...new Set(items.flatMap(item =>
        item.reviewers?.map(rev => rev.reviewer?.email).filter(Boolean) || []
      ))];

      const lowerEmails = rawEmails.map(e => e.toLowerCase().trim());
      const employeesByEmail = rawEmails.length > 0 ?
        await Employee.find(
          {
            $or: [
              { email: { $in: rawEmails } },
              { email: { $in: lowerEmails } }
            ]
          },
          { employeeName: 1, email: 1 }
        ).lean() : [];

      const emailToEmployeeMap = employeesByEmail.reduce((acc, emp) => {
        if (emp.email) {
          acc[emp.email.toLowerCase().trim()] = emp.employeeName;
        }
        return acc;
      }, {});

      // Enhance reviewer data with employee names
      items.forEach(item => {
        if (item.reviewers) {
          item.reviewers.forEach(reviewer => {
            const email = reviewer.reviewer?.email?.toLowerCase().trim();
            if (email && emailToEmployeeMap[email]) {
              reviewer.reviewer.employeeName = emailToEmployeeMap[email];
            }
          });
        }
      });

      // Transform data for the Feedback tab
      const feedbacks = items.flatMap(review =>
        review.reviewers.map(r => ({
          _id: `${review._id}_${r.reviewer?._id || r.reviewer}`,
          reviewId: review._id,
          employee: review.employee,
          from: r.reviewer?.employeeName || r.reviewer?.userName || r.reviewer?.email || "Unknown",
          type: r.reviewerType,
          status: r.status === FeedbackStatus.SUBMITTED ? "Submitted" : "Pending",
          date: r.submittedAt || review.updatedAt,
        }))
      );

      res.status(200).json({ success: true, data: feedbacks });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch feedbacks" });
    }
  }

  // --- Analytics & Overview ---

  static async getOverviewStats(req, res) {
    try {
      const { cycleId } = req.query;
      const filter = { isArchived: false };

      if (cycleId && cycleId !== "[object Object]" && cycleId !== "undefined" && cycleId !== "null") {
        const [id, order] = cycleId.split('_');
        if (id && order && !isNaN(parseInt(order))) {
          try {
            filter.reviewCycleId = new mongoose.Types.ObjectId(id);
            filter.cycleOrder = parseInt(order);
          } catch (e) { }
        }
      }

      const reviews = await PerformanceReview.find(filter)
        .populate({ path: 'employee', select: 'employeeName email' })
        .sort({ updatedAt: -1 });

      const totalStarted = reviews.length;
      const completed = reviews.filter(r => r.status === ReviewStatus.COMPLETED).length;
      const inProgress = reviews.filter(r => [ReviewStatus.SELF_EVALUATION, ReviewStatus.MANAGER_REVIEW, ReviewStatus.PEER_REVIEW, ReviewStatus.HR_REVIEW, ReviewStatus.AWAITING_ACKNOWLEDGMENT].includes(r.status)).length;
      const notStarted = reviews.filter(r => r.status === ReviewStatus.DRAFT).length;
      const pendingReviews = reviews.filter(r => [ReviewStatus.SELF_EVALUATION, ReviewStatus.MANAGER_REVIEW, ReviewStatus.PEER_REVIEW, ReviewStatus.HR_REVIEW].includes(r.status)).length;
      const pendingApprovals = reviews.filter(r => r.status === ReviewStatus.MANAGER_REVIEW || r.status === ReviewStatus.HR_REVIEW).length;

      // 1. Fetch real objective data from AssignedObjective model
      const { AssignedObjective } = require("../../model/PerformanceManagement/AssignedObjective");

      let objectiveFilter = { assignedTo: { $ne: null } };
      if (filter.reviewCycleId) {
        try {
          const reviewCycle = await ReviewCycle.findById(filter.reviewCycleId);
          if (reviewCycle) {
            const targetCycle = reviewCycle.cycles.find(c => c.order === filter.cycleOrder);
            if (targetCycle) {
              objectiveFilter.assignedAt = { $gte: targetCycle.startDate, $lte: targetCycle.endDate };
            }
          }
        } catch (err) {
          // Failed to filter objectives by cycle, using all objectives
        }
      }

      const objectives = await AssignedObjective.find(objectiveFilter).lean();
      const now = new Date();
      const totalObjectives = objectives.length;
      const completedObjectives = objectives.filter(o => o.status === 2).length;
      const inProgressObjectives = objectives.filter(o => o.status === 1).length;
      const overdueObjectives = objectives.filter(o => o.dueDate && new Date(o.dueDate) < now && o.status !== 2).length;
      const objectivePercentage = totalObjectives > 0 ? Math.round((completedObjectives / totalObjectives) * 100) : 0;

      // 2. Calculate competency coverage from feedback responses
      const { PerformanceManagementSetting } = require("../../model/PerformanceManagement/Settings/PerformanceManagementSetting");
      const settings = await PerformanceManagementSetting.findOne({});

      let totalCompetencyLinks = 0;
      let metCompetencyCount = 0;

      for (const review of reviews) {
        const ratingsMap = new Map();
        review.feedbackResponses.forEach(resp => {
          if (typeof resp.response === 'number') {
            const qId = resp.questionId?.toString();
            if (!ratingsMap.has(qId)) ratingsMap.set(qId, []);
            ratingsMap.get(qId).push(resp.response);
          }
        });
        ratingsMap.forEach((ratings) => {
          const avg = ratings.reduce((a, b) => a + b, 0) / ratings.length;
          totalCompetencyLinks++;
          if (avg >= 3.5) metCompetencyCount++;
        });
      }

      const competencyPercentage = totalCompetencyLinks > 0 ? Math.round((metCompetencyCount / totalCompetencyLinks) * 100) : 0;

      // 3. Build recent activities from review updates
      const recentActivities = reviews.slice(0, 10).map((r, i) => {
        const empName = r.employee?.employeeName || 'An employee';
        let action = 'updated their review';
        if (r.status === ReviewStatus.SELF_EVALUATION) action = 'started self-evaluation';
        else if (r.status === ReviewStatus.MANAGER_REVIEW) action = 'completed self-evaluation';
        else if (r.status === ReviewStatus.PEER_REVIEW) action = 'is awaiting peer review';
        else if (r.status === ReviewStatus.HR_REVIEW) action = 'completed manager review';
        else if (r.status === ReviewStatus.AWAITING_ACKNOWLEDGMENT) action = 'is awaiting acknowledgment';
        else if (r.status === ReviewStatus.COMPLETED) action = 'completed performance review';

        return {
          id: r._id?.toString() || String(i),
          actor: empName,
          action,
          timestamp: r.updatedAt
            ? new Date(r.updatedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
            : 'Recently'
        };
      });

      // 4. Stats summary cards
      const stats = [
        { title: "Reviews Initiated", value: totalStarted.toLocaleString(), subText: "Total started" },
        { title: "Completed Reviews", value: completed.toLocaleString(), subText: "Finalized" },
        { title: "In Progress", value: inProgress.toLocaleString(), subText: "Actively being reviewed" },
        { title: "Not Started", value: notStarted.toLocaleString(), subText: "Pending initiation" },
      ];

      const statusPieData = [
        { type: "Completed", value: completed },
        { type: "Inprogress", value: inProgress },
        { type: "Not Started", value: notStarted },
      ];

      // 5. Dynamic Department Data
      const aggFilter = { isArchived: false };
      if (filter.reviewCycleId) {
        aggFilter.reviewCycleId = filter.reviewCycleId; // Already an ObjectId from above
        aggFilter.cycleOrder = filter.cycleOrder;
      }
      const deptStats = await PerformanceReview.aggregate([
        { $match: aggFilter },
        { $lookup: { from: "employees", localField: "employee", foreignField: "_id", as: "employeeData" } },
        { $unwind: { path: "$employeeData", preserveNullAndEmptyArrays: true } },
        { $lookup: { from: "departments", localField: "employeeData.department", foreignField: "_id", as: "deptData" } },
        { $unwind: { path: "$deptData", preserveNullAndEmptyArrays: true } },
        { $group: { _id: { $ifNull: ["$deptData.departmentName", "Unknown"] }, value: { $sum: 1 } } },
        { $project: { department: "$_id", value: 1, _id: 0 } }
      ]);

      res.status(200).json({
        success: true,
        data: {
          stats,
          statusPieData,
          deptBarData: deptStats,
          objectiveCompletion: { percentage: objectivePercentage, total: totalObjectives, completed: completedObjectives },
          objectivesByStatus: { completed: completedObjectives, inProgress: inProgressObjectives, overdue: overdueObjectives },
          competencyCoverage: { percentage: competencyPercentage, met: metCompetencyCount, required: totalCompetencyLinks },
          pendingReviews,
          pendingApprovals,
          recentActivities,
        }
      });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch overview stats" });
    }
  }

  static async initiateCycle(req, res) {
    try {
      const { cycleId } = req.body;
      if (!cycleId) throw new Error("Cycle ID is required");

      const [id, order] = cycleId.split('_');
      const orderNum = parseInt(order);

      // 1. Activate the cycle in ReviewCycle model
      const { ReviewCycle } = require("../../model/PerformanceManagement/ReviewCycle");
      const reviewCycle = await ReviewCycle.findById(id);
      if (!reviewCycle) throw new Error("Review cycle not found");

      await reviewCycle.activateCycle(orderNum, req.user?._id);

      // 2. Update all associated reviews status from draft to self_evaluation
      const result = await PerformanceReview.updateMany(
        {
          reviewCycleId: id,
          cycleOrder: orderNum,
          status: ReviewStatus.DRAFT
        },
        {
          $set: { status: ReviewStatus.SELF_EVALUATION }
        }
      );

      res.status(200).json({
        success: true,
        message: `Cycle initiated successfully. ${result.modifiedCount} reviews updated.`,
        data: result
      });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to initiate review cycle", error: error.message });
    }
  }

  // --- Manager Specific ---

  static async getManagerOverviewStats(req, res) {
    try {
      const managerId = req.user?._id;
      if (!managerId) return res.status(401).json({ success: false, message: "Unauthorized" });

      const { cycleId } = req.query;
      const filter = { primaryReviewer: managerId, isArchived: false };

      if (cycleId && cycleId !== "undefined" && cycleId !== "null" && cycleId !== "all") {
        const [id, order] = cycleId.split('_');
        if (id && order && !isNaN(parseInt(order))) {
          filter.reviewCycleId = id;
          filter.cycleOrder = parseInt(order);
        } else if (id) {
          filter.reviewCycleId = id;
        }
      }

      const reviews = await PerformanceReview.find(filter)
        .populate({ path: 'employee', select: 'employeeName email designation designationLevel', populate: { path: 'designation', select: 'title' } })
        .sort({ updatedAt: -1 });

      const totalReviews = reviews.length;
      const completedReviews = reviews.filter(r => r.status === ReviewStatus.COMPLETED).length;
      const activeReviews = reviews.filter(r => ![ReviewStatus.COMPLETED, ReviewStatus.CANCELLED, ReviewStatus.ARCHIVED, ReviewStatus.DRAFT].includes(r.status)).length;
      const teamCompletionRate = totalReviews > 0 ? Math.round((completedReviews / totalReviews) * 100) : 0;

      // Pending approvals = reviews where manager still needs to act
      const pendingApprovals = reviews.filter(r =>
        r.status === ReviewStatus.MANAGER_REVIEW &&
        r.reviewers.some(rev =>
          (rev.reviewer?._id || rev.reviewer)?.toString() === managerId.toString() &&
          (rev.reviewerType === "manager" || rev.reviewerType === "supervisor") &&
          rev.status !== FeedbackStatus.SUBMITTED
        )
      ).length;

      // Team objectives from AssignedObjective for team members
      const { AssignedObjective } = require("../../model/PerformanceManagement/AssignedObjective");
      const uniqueEmployeeIds = [...new Set(reviews.map(r => r.employee?._id?.toString()).filter(Boolean))];
      const teamObjectivesCount = uniqueEmployeeIds.length > 0
        ? await AssignedObjective.countDocuments({ assignedTo: { $in: uniqueEmployeeIds }, status: { $ne: null } })
        : 0;

      // Build team members list from reviews
      const formatLevel = (level) => {
        if (!level) return "";
        const roman = ["I", "II", "III", "IV"];
        return roman[level - 1] || level;
      };

      const teamMembersMap = new Map();
      reviews.forEach(r => {
        const empId = r.employee?._id?.toString();
        if (!empId || teamMembersMap.has(empId)) return;

        const title = r.employee?.designation?.title || 'Staff';
        const level = formatLevel(r.employee?.designationLevel);
        const role = level ? `${title} ${level}` : title;

        const selfReviewer = r.reviewers.find(rev => rev.reviewerType === 'self');
        const peerReviewers = r.reviewers.filter(rev => rev.reviewerType === 'peer');
        const managerReviewer = r.reviewers.find(rev =>
          (rev.reviewer?._id || rev.reviewer)?.toString() === managerId.toString() &&
          (rev.reviewerType === 'manager' || rev.reviewerType === 'supervisor')
        );

        const selfScore = selfReviewer?.status === FeedbackStatus.SUBMITTED ? (selfReviewer.overallRating || 1) : 0;
        const peerScore = peerReviewers.length > 0
          ? Math.round(peerReviewers.reduce((sum, p) => sum + (p.status === FeedbackStatus.SUBMITTED ? (p.overallRating || 0) : 0), 0) / peerReviewers.length)
          : 0;
        const managerScore = managerReviewer?.status === FeedbackStatus.SUBMITTED ? (managerReviewer.overallRating || 1) : 0;

        let reviewStatus = 'pending';
        if (r.status === ReviewStatus.COMPLETED) reviewStatus = 'completed';
        else if ([ReviewStatus.SELF_EVALUATION, ReviewStatus.MANAGER_REVIEW, ReviewStatus.PEER_REVIEW, ReviewStatus.HR_REVIEW].includes(r.status)) reviewStatus = 'in-progress';

        teamMembersMap.set(empId, {
          id: empId,
          reviewId: r._id,
          employee: r.employee?.employeeName || 'Unknown',
          role,
          reviewStatus,
          selfReview: selfScore,
          peerReview: peerScore,
          managerReview: managerScore,
          finalScore: r.overallRating?.finalScore || r.overallRating?.score || 0
        });
      });

      const teamMembers = Array.from(teamMembersMap.values());

      // Recent activities from review updates
      const recentActivities = reviews.slice(0, 8).map((r, i) => {
        const empName = r.employee?.employeeName || 'Employee';
        let title = `${empName}'s review updated`;
        let description = `Status: ${r.status}`;
        if (r.status === ReviewStatus.SELF_EVALUATION) { title = `${empName} started self-evaluation`; description = 'Waiting for self-review submission'; }
        else if (r.status === ReviewStatus.MANAGER_REVIEW) { title = `${empName}'s self-review submitted`; description = 'Awaiting your review'; }
        else if (r.status === ReviewStatus.PEER_REVIEW) { title = `${empName}'s manager review pending`; description = 'Peer review in progress'; }
        else if (r.status === ReviewStatus.COMPLETED) { title = `${empName}'s review completed`; description = 'Review cycle finalized'; }

        return {
          id: r._id?.toString() || String(i),
          type: 'employee',
          title,
          description,
          timestamp: r.updatedAt
            ? new Date(r.updatedAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
            : 'Recently'
        };
      });

      res.status(200).json({
        success: true,
        data: {
          teamObjectives: teamObjectivesCount,
          pendingApprovals,
          teamCompletionRate,
          activeReviews,
          teamMembers,
          recentActivities
        }
      });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch manager stats" });
    }
  }

  static async getManagerTeamCompetencies(req, res) {
    try {
      const managerId = req.user?._id;
      if (!managerId) return res.status(401).json({ success: false, message: "Unauthorized" });

      const { cycleId } = req.query;
      const userRoleFull = req.user?.role?.toUpperCase();
      const isAdmin = userRoleFull === 'ADMIN' || userRoleFull === 'HR';


      // Import services for better performance and consistency
      const CompetencyStatusService = require("../../services/CompetencyStatusService");
      const SettingsValidationService = require("../../services/SettingsValidationService");

      // Get validated performance settings
      const settings = await SettingsValidationService.getValidatedSettings();

      // Extract validated settings for use in calculations
      const competencySettings = settings.competencies;
      const gapDetectionEnabled = competencySettings.gapDetection.enabled;
      const ratingScale = settings.general.ratingScale;

      // Initialize maps for data aggregation
      const categoryStatsMap = new Map();
      const employeeCompetencyMap = new Map();

      // Build filter
      const filter = { isArchived: false };

      // If not admin, only show team members where this user is primary reviewer
      if (!isAdmin) {
        filter.primaryReviewer = managerId;
      }

      // Filter by cycle if provided
      if (cycleId && cycleId !== 'all' && cycleId !== 'undefined' && cycleId !== "[object Object]") {
        const [id, order] = cycleId.split('_');
        if (id && order && !isNaN(parseInt(order))) {
          filter.reviewCycleId = id;
          filter.cycleOrder = parseInt(order);
        }
      }

      // 1. Fetch all unique employees based on filter
      const reviews = await PerformanceReview.find(filter)
        .populate({
          path: 'employee',
          populate: { path: 'designation', select: 'title' }
        });


      const uniqueEmployeesMap = new Map();
      reviews.forEach(r => {
        if (r.employee && !uniqueEmployeesMap.has(r.employee._id.toString())) {
          uniqueEmployeesMap.set(r.employee._id.toString(), r.employee);
        }
      });


      const employees = Array.from(uniqueEmployeesMap.values());

      const teamMembers = [];
      const teamCompetencies = [];

      // categoryStatsMap is already initialized above

      for (const emp of employees) {
        const designationId = emp.designation?._id;
        const designationLevel = emp.designationLevel;
        const displayName = emp.employeeName || `${emp.firstName} ${emp.lastName}`.trim() || "Unknown Employee";

        // Build inner filter for employee reviews
        const empReviewFilter = {
          employee: emp._id,
          isArchived: false,
          'feedbackResponses.0': { $exists: true }
        };

        // If cycle specific filtering is active (from the outer filter), apply it here
        if (filter.reviewCycleId) {
          empReviewFilter.reviewCycleId = filter.reviewCycleId;
          empReviewFilter.cycleOrder = filter.cycleOrder;
        }

        // Fetch reviews with feedback
        const empReviews = await PerformanceReview.find(empReviewFilter).sort({ updatedAt: -1 });

        // Use the service to calculate competency status - Pass designation title for robust matching
        const competencyStatuses = await CompetencyStatusService.calculateCompetencyStatus(
          emp._id.toString(),
          [].concat(...empReviews.map(r => r.feedbackResponses || [])),
          designationId,
          designationLevel,
          emp.designation?.title
        );

        // Store individual employee competencies for detailed heatmap
        if (!employeeCompetencyMap.has(emp._id.toString())) {
          employeeCompetencyMap.set(emp._id.toString(), {
            id: emp._id,
            name: displayName,
            title: emp.designation?.title + (designationLevel ? ` ${designationLevel}` : "") || "Employee",
            competencies: {},
            categories: {} // Add category-level data
          });
        }

        const employeeCompetency = employeeCompetencyMap.get(emp._id.toString());

        // Add individual competency statuses
        competencyStatuses.forEach(c => {
          const competencyTitle = c.title || c.competency?.title || 'Unknown';
          const competencyCategory = c.category || 'General';
          // Normalize status names to match frontend expectations
          let normalizedStatus = c.status || "Not Started";
          if (normalizedStatus === "Exceeds") {
            normalizedStatus = "Exceed";
          }

          employeeCompetency.competencies[competencyTitle] = normalizedStatus;

          // Also store by category
          if (!employeeCompetency.categories[competencyCategory]) {
            employeeCompetency.categories[competencyCategory] = {
              competencies: [],
              overallStatus: "Not Started"
            };
          }

          employeeCompetency.categories[competencyCategory].competencies.push({
            title: competencyTitle,
            status: normalizedStatus
          });
        });

        // Calculate overall status for each category
        Object.keys(employeeCompetency.categories).forEach(category => {
          const categoryData = employeeCompetency.categories[category];
          const statuses = categoryData.competencies.map(c => c.status);

          const hasGap = statuses.some(s => s === "Gap");
          const hasExceed = statuses.some(s => s === "Exceed");
          const allMet = statuses.every(s => s === "Met" || s === "Exceed");

          if (hasGap) {
            categoryData.overallStatus = "Gap";
          } else if (hasExceed && allMet) {
            categoryData.overallStatus = "Exceed";
          } else if (allMet) {
            categoryData.overallStatus = "Met";
          } else {
            categoryData.overallStatus = "Not Started";
          }
        });

        // Group for profile cards - more robust filtering using service-returned flags
        const core = competencyStatuses.filter(c =>
          c.isCore || c.category?.toLowerCase().includes("core")
        );
        const functional = competencyStatuses.filter(c =>
          !c.isCore && (c.category?.toLowerCase().includes("role") || c.category?.toLowerCase().includes("functional"))
        );
        const leadership = competencyStatuses.filter(c =>
          (c.category?.toLowerCase().includes("leadership"))
        );

        // Helper for robust status matching
        const isMetStatus = (s) => ["Met", "Exceed", "Exceeds"].includes(s);
        const isGapStatus = (s) => ["Gap", "Critical Gap", "Not Met"].includes(s);

        const calcMet = (arr) => arr.length > 0 ? Math.round((arr.filter(c => isMetStatus(c.status)).length / arr.length) * 100) : 0;

        teamMembers.push({
          id: emp._id,
          name: displayName,
          title: emp.designation?.title + (designationLevel ? ` ${designationLevel}` : "") || "Employee",
          coreCompetencies: calcMet(core),
          functionalCompetencies: calcMet(functional),
          leadershipCompetencies: calcMet(leadership),
          totalGaps: competencyStatuses.filter(c => isGapStatus(c.status)).length,
        });

        // Aggregate gap counts by category for heatmap
        competencyStatuses.forEach(c => {
          const cat = c.category || "General";
          if (!categoryStatsMap.has(cat)) {
            categoryStatsMap.set(cat, { category: cat, lowGap: 0, mediumGap: 0, highGap: 0 });
          }
          const stats = categoryStatsMap.get(cat);

          if (c.status === "Gap") {
            // Calculate gap severity based on distance from category-specific target
            const currentLevel = c.level || 0;
            const targetLevel = c.targetLevel || 0;
            const thresholdUsed = c.thresholdUsed || targetLevel;

            // Determine gap severity based on how far from target
            const gapPercentage = targetLevel > 0 ? ((targetLevel - currentLevel) / targetLevel) * 100 : 0;

            if (gapPercentage <= 20) {
              stats.lowGap++;
            } else if (gapPercentage <= 50) {
              stats.mediumGap++;
            } else {
              stats.highGap++;
            }
          }
        });
      }

      const categoryStats = Array.from(categoryStatsMap.values());
      const employeeCompetencies = Array.from(employeeCompetencyMap.values());

      res.status(200).json({
        success: true,
        data: {
          teamMembers,
          teamCompetencies: categoryStats, // Keep for existing heatmap
          employeeCompetencies, // New data for detailed heatmap
          settings: {
            ratingScale: ratingScale.type,
            maxRating: ratingScale.maxRating,
            gapDetectionEnabled,
            thresholdPercentage: competencySettings.thresholds.minThresholdPercentage,
            ratingLabels: ratingScale.labels
          }
        }
      });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch team competencies" });
    }
  }

  static async getManagerReviewTasks(req, res) {
    try {
      const managerId = req.user?._id;
      if (!managerId) return res.status(401).json({ success: false, message: "Unauthorized" });

      const reviews = await PerformanceReview.find({
        $or: [
          { primaryReviewer: managerId },
          { "reviewers.reviewer": managerId }
        ],
        isArchived: false,
        status: { $ne: ReviewStatus.DRAFT }
      })
        .populate("employee", "employeeName designation email designationLevel")
        .populate({
          path: "employee",
          populate: { path: "designation", select: "title" }
        })
        .populate("reviewers.reviewer", "userName email")
        .sort({ updatedAt: -1 });

      const formatLevel = (level) => {
        if (!level) return "";
        const roman = ["I", "II", "III", "IV"];
        return roman[level - 1] || level;
      };

      const tasks = reviews.map(r => {
        const title = r.employee?.designation?.title || "Staff";
        const level = formatLevel(r.employee?.designationLevel);
        const role = level ? `${title} ${level}` : title;
        const selfReviewer = r.reviewers.find(rev => rev.reviewerType === "self");
        const selfReviewStatus = selfReviewer?.status || FeedbackStatus.PENDING;

        const peerReviewers = r.reviewers.filter(rev => rev.reviewerType === "peer");
        const completedPeers = peerReviewers.filter(rev => rev.status === FeedbackStatus.SUBMITTED).length;

        const managerReviewer = r.reviewers.find(rev => {
          const revId = (rev.reviewer?._id || rev.reviewer)?.toString();
          return revId === managerId.toString() &&
            (rev.reviewerType === ReviewerType.MANAGER || rev.reviewerType === "supervisor");
        });
        const supervisorReviewStatus = managerReviewer?.status || FeedbackStatus.PENDING;

        const mapStatus = (status) => {
          if (status === FeedbackStatus.SUBMITTED) return "Completed";
          if (status === FeedbackStatus.IN_PROGRESS) return "In Progress";
          return "Pending";
        };

        // Manager can start review if not in draft, even before self-review is completed
        const canStartManagerReview =
          r.status !== ReviewStatus.DRAFT &&
          r.status !== ReviewStatus.COMPLETED &&
          supervisorReviewStatus !== FeedbackStatus.SUBMITTED;

        // Determine overall phase label
        let phase = "Draft";
        if (r.status === ReviewStatus.SELF_EVALUATION) phase = "Self Evaluation";
        else if (r.status === ReviewStatus.MANAGER_REVIEW) phase = "Manager Review";
        else if (r.status === ReviewStatus.PEER_REVIEW) phase = "Peer Review";
        else if (r.status === ReviewStatus.COMPLETED) phase = "Completed";
        else if (r.status === ReviewStatus.AWAITING_ACKNOWLEDGMENT) phase = "Awaiting Acknowledgment";

        return {
          key: r._id,
          employee: {
            _id: r.employee?._id,
            employeeName: r.employee?.employeeName || "Unknown",
            designation: r.employee?.designation || null,
            email: r.employee?.email || "",
          },
          role: role,
          selfReview: mapStatus(selfReviewStatus),
          peerReviews: `${completedPeers}/${peerReviewers.length} completed`,
          supervisorReview: mapStatus(supervisorReviewStatus),
          status: r.status,
          phase,
          canStartManagerReview,
          isCompleted: r.status === ReviewStatus.COMPLETED,
          reviewPeriod: r.reviewPeriod,
        };
      });

      res.status(200).json({ success: true, data: tasks });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch review tasks" });
    }
  }

  static async getManagerPastReviews(req, res) {
    try {
      const managerId = req.user?._id;
      if (!managerId) return res.status(401).json({ success: false, message: "Unauthorized" });

      const filter = {
        primaryReviewer: managerId,
        isArchived: false,
        status: ReviewStatus.COMPLETED
      };

      const reviews = await PerformanceReview.find(filter)
        .populate("employee", "employeeName designation designationLevel")
        .populate({
          path: "employee",
          populate: { path: "designation", select: "title" }
        })
        .sort({ updatedAt: -1 });

      const formatLevel = (level) => {
        if (!level) return "";
        const roman = ["I", "II", "III", "IV"];
        return roman[level - 1] || level;
      };

      const pastReviews = reviews.map(r => {
        const title = r.employee?.designation?.title || "Staff";
        const level = formatLevel(r.employee?.designationLevel);
        const role = level ? `${title} ${level}` : title;

        return {
          id: r._id,
          name: r.employee?.employeeName || "Unknown",
          year: new Date(r.reviewPeriod.startDate).getFullYear(),
          designation: role
        };
      });

      res.status(200).json({ success: true, data: pastReviews });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch past reviews" });
    }
  }

  static async getReviewDetails(req, res) {
    try {
      const { reviewId } = req.params;
      const review = await PerformanceReview.findById(reviewId)
        .populate("employee", "employeeName designation email department designationLevel")
        .populate({
          path: "employee",
          populate: [
            { path: "designation", select: "title" },
            { path: "department", select: "departmentName" }
          ]
        })
        .populate("reviewers.reviewer", "userName email")
        .populate("feedbackResponses.submittedBy", "userName email");

      if (!review) return res.status(404).json({ success: false, message: "Review not found" });

      // Enrichment logic: match reviewer emails to Employee names (replicated from getAssignedReviews)
      const reviewObj = review.toObject();

      // Fetch performance settings for anonymity configuration
      const SettingsValidationService = require("../../services/SettingsValidationService");
      let anonymity = { peerReviewsAnonymousToEmployee: true, peerReviewsAnonymousToManager: false };
      try {
        const validatedSettings = await SettingsValidationService.getValidatedSettings();
        if (validatedSettings.reviews?.anonymity) {
          anonymity = validatedSettings.reviews.anonymity;
        }
      } catch (err) {
        // Fallback
      }

      const currentUserId = req.user?._id?.toString();
      const currentUserEmail = req.user?.email?.toLowerCase().trim();
      const employeeEmail = (review.employee?.email || "").toLowerCase().trim();
      const isEmployee = currentUserEmail && employeeEmail && (currentUserEmail === employeeEmail);
      const isManager = (review.primaryReviewer?._id || review.primaryReviewer)?.toString() === currentUserId;
      const isPeerAnonymized = (isEmployee && anonymity.peerReviewsAnonymousToEmployee) ||
                               (isManager && anonymity.peerReviewsAnonymousToManager);

      // Create a map of real reviewer user ID to dummy ID if anonymized
      const peerIdMap = new Map();
      if (isPeerAnonymized && reviewObj.reviewers) {
        let dummyCounter = 1;
        reviewObj.reviewers.forEach(rev => {
          if (rev.reviewerType === 'peer') {
            const realIdStr = (rev.reviewer?._id || rev.reviewer)?.toString();
            if (realIdStr) {
              const hexId = String(dummyCounter).padStart(24, '0');
              const dummyId = new mongoose.Types.ObjectId(hexId);
              peerIdMap.set(realIdStr, dummyId);
              dummyCounter++;
            }
          }
        });
      }

      // Map reviewers and handle email collection for non-anonymized peers
      const reviewerEmails = reviewObj.reviewers
        ?.map(rev => {
          const isPeer = rev.reviewerType === 'peer';
          const maskIdentity = isPeer && isPeerAnonymized;
          if (maskIdentity) {
            const realIdStr = (rev.reviewer?._id || rev.reviewer)?.toString();
            const dummyId = peerIdMap.get(realIdStr);
            rev.reviewer = {
              _id: dummyId,
              userName: "Anonymous Peer",
              email: "",
              employeeName: "Anonymous Peer"
            };
            return null;
          }
          return rev.reviewer?.email;
        })
        .filter(Boolean) || [];

      if (reviewerEmails.length > 0) {
        const lowerEmails = reviewerEmails.map(e => e.toLowerCase().trim());
        const employeesByEmail = await Employee.find(
          {
            $or: [
              { email: { $in: reviewerEmails } },
              { email: { $in: lowerEmails } }
            ]
          },
          { employeeName: 1, email: 1 }
        ).lean();

        const emailToEmployeeMap = employeesByEmail.reduce((acc, emp) => {
          if (emp.email) {
            acc[emp.email.toLowerCase().trim()] = emp.employeeName;
          }
          return acc;
        }, {});

        if (reviewObj.reviewers) {
          reviewObj.reviewers.forEach(rev => {
            const isPeer = rev.reviewerType === 'peer';
            if (isPeer && isPeerAnonymized) return; // Already masked

            const email = rev.reviewer?.email?.toLowerCase().trim();
            if (email && emailToEmployeeMap[email]) {
              rev.reviewer.employeeName = emailToEmployeeMap[email];
            }
          });
        }
      }

      if (reviewObj.reviewers) {
        reviewObj.reviewers.forEach(rev => {
          // Mask draft overall ratings and comments for anyone other than the author
          const revId = rev.reviewer?._id?.toString() || rev.reviewer?.toString();
          // Note: if peer is anonymized, the dummy ID won't match currentUserId, which is correct
          if (revId !== currentUserId && (rev.status === FeedbackStatus.DRAFT || rev.status === FeedbackStatus.IN_PROGRESS)) {
            rev.overallRating = null;
            rev.reviewerComments = null;
            if (rev.metadata) {
              rev.metadata.overallRating = null;
              rev.metadata.comments = null;
            }
          }
        });
      }

      // Scrub the raw feedback responses array so drafts are never sent to the frontend
      if (reviewObj.feedbackResponses) {
        reviewObj.feedbackResponses = reviewObj.feedbackResponses.filter(resp => {
          const responderId = resp.submittedBy?._id?.toString() || resp.submittedBy?.toString();
          if (responderId === currentUserId) return true;

          const isPeer = peerIdMap.has(responderId);
          if (isPeer) {
            const dummyId = peerIdMap.get(responderId);
            const responderInReviewers = reviewObj.reviewers?.find(r =>
              (r.reviewer?._id?.toString() || r.reviewer?.toString()) === dummyId.toString()
            );
            return responderInReviewers && responderInReviewers.status !== FeedbackStatus.DRAFT && responderInReviewers.status !== FeedbackStatus.IN_PROGRESS;
          } else {
            const responderInReviewers = reviewObj.reviewers?.find(r =>
              (r.reviewer?._id?.toString() || r.reviewer?.toString()) === responderId
            );
            return responderInReviewers && responderInReviewers.status !== FeedbackStatus.DRAFT && responderInReviewers.status !== FeedbackStatus.IN_PROGRESS;
          }
        });

        // Apply peer reviewer anonymity to the raw feedback responses
        reviewObj.feedbackResponses.forEach(resp => {
          const responderId = resp.submittedBy?._id?.toString() || resp.submittedBy?.toString();
          if (responderId !== currentUserId && peerIdMap.has(responderId)) {
            const dummyId = peerIdMap.get(responderId);
            resp.submittedBy = {
              _id: dummyId,
              userName: "Anonymous Peer",
              email: ""
            };
          }
        });
      }

      // 1. Fetch Assigned Objectives for the employee and cycle
      const { AssignedObjective } = require("../../model/PerformanceManagement/AssignedObjective");
      const objectiveFilter = {
        assignedTo: review.employee?._id || review.employee,
      };

      // If cycle is linked, try to filter objectives by cycle dates
      if (review.reviewCycleId) {
        const { ReviewCycle } = require("../../model/PerformanceManagement/ReviewCycle");
        const cycle = await ReviewCycle.findById(review.reviewCycleId);
        if (cycle) {
          const subCycle = cycle.cycles.find(c => c.order === review.cycleOrder);
          if (subCycle) {
            objectiveFilter.assignedAt = { $gte: subCycle.startDate, $lte: subCycle.endDate };
          }
        }
      }

      const assignments = await AssignedObjective.find(objectiveFilter).lean();
      const objectiveStats = {
        total: assignments.length,
        completedPct: assignments.length > 0 ? Math.round((assignments.filter(a => a.status === 2).length / assignments.length) * 100) : 0,
        inProgressPct: assignments.length > 0 ? Math.round((assignments.filter(a => a.status === 1).length / assignments.length) * 100) : 0,
        carriedOver: 0
      };
      const objectiveItems = assignments.map(a => ({
        id: a._id,
        title: a.name || a.title,
        status: a.status === 2 ? "Completed" : (a.status === 1 ? "In Progress" : "Pending"),
        priority: a.priority || "Medium",
        target: 100,
        achieved: a.calculatedProgress || 0,
        completedAt: a.completionDate ? new Date(a.completionDate).toLocaleDateString() : undefined
      }));

      // 2. Fetch/Calculate Competency Stats
      const CompetencyStatusService = require("../../services/CompetencyStatusService");
      const competencyStatuses = await CompetencyStatusService.calculateCompetencyStatus(
        review.employee?._id?.toString(),
        reviewObj.feedbackResponses || [],
        review.employee?.designation?._id?.toString(),
        review.employee?.designationLevel
      );

      const metCount = competencyStatuses.filter(c => c.status === "Met" || c.status === "Exceed").length;
      const compStats = {
        overallScore: `${review.overallRating?.score || 0}/5`,
        metPct: competencyStatuses.length > 0 ? Math.round((metCount / competencyStatuses.length) * 100) : 0,
        gapsPct: competencyStatuses.length > 0 ? Math.round((competencyStatuses.filter(c => c.status === "Gap").length / competencyStatuses.length) * 100) : 0
      };

      const competencyCategories = [];
      const catMap = new Map();
      competencyStatuses.forEach(c => {
        const cat = c.category || "Competencies";
        if (!catMap.has(cat)) catMap.set(cat, { id: cat, title: cat, total: 0, met: 0, gaps: 0 });
        const s = catMap.get(cat);
        s.total++;
        if (c.status === "Met" || c.status === "Exceed") s.met++;
        else if (c.status === "Gap") s.gaps++;
      });
      catMap.forEach(s => {
        competencyCategories.push({
          ...s,
          metPct: Math.round((s.met / s.total) * 100)
        });
      });

      const competencyItems = competencyStatuses.map(c => ({
        id: c.id,
        title: c.title,
        category: c.category,
        status: (c.status === "Met" || c.status === "Exceed") ? "Met" : (c.status === "Gap" ? "Gap" : "Not Started"),
        targetLevel: c.targetLevel && c.maxRating ? `${c.targetLevel} / ${c.maxRating}` : c.targetLevel || "3.5 / 5",
        currentLevel: c.currentLevel || "-",
        lastAssessed: c.lastAssessed || new Date(review.updatedAt).toLocaleDateString()
      }));

      // 3. Construct Timeline (Simplified history from timestamps)
      const timeline = [
        { status: "Draft", date: review.createdAt, completed: true },
        { status: "Initiated", date: review.reviewPeriod?.startDate, completed: review.status !== "draft" },
        { status: "Completion", date: review.reviewPeriod?.endDate, completed: review.status === "completed" }
      ];

      // 4. Feedback mapping (grouped by question)
      const feedbackMap = new Map();
      review.feedbackQuestions?.forEach(q => {
        // Use questionId for mapping as it's the identifier used in responses
        const qId = q.questionId?.toString() || q._id?.toString();
        feedbackMap.set(qId, {
          question: q.question,
          targetAudience: q.targetAudience || "all",
          responses: []
        });
      });

      review.feedbackResponses?.forEach(resp => {
        const qId = resp.questionId?.toString();
        if (feedbackMap.has(qId)) {
          // Hide draft responses for others
          const responderId = resp.submittedBy?._id?.toString() || resp.submittedBy?.toString();
          
          const isPeer = peerIdMap.has(responderId);
          let responderInReviewers = null;
          if (isPeer) {
            const dummyId = peerIdMap.get(responderId);
            responderInReviewers = reviewObj.reviewers?.find(r =>
              (r.reviewer?._id?.toString() || r.reviewer?.toString()) === dummyId.toString()
            );
          } else {
            responderInReviewers = reviewObj.reviewers?.find(r =>
              (r.reviewer?._id?.toString() || r.reviewer?.toString()) === responderId
            );
          }

          if (responderId === currentUserId || (responderInReviewers && responderInReviewers.status !== FeedbackStatus.IN_PROGRESS && responderInReviewers.status !== FeedbackStatus.DRAFT)) {
            let displayUser = resp.submittedBy?.userName || "Anonymous";
            if (isPeer && isPeerAnonymized) {
              displayUser = "Anonymous Peer";
            }
            feedbackMap.get(qId).responses.push({
              user: displayUser,
              role: responderInReviewers?.reviewerType || "Reviewer",
              response: resp.response,
              date: resp.submittedAt
            });
          }
        }
      });

      const feedback = Array.from(feedbackMap.values());

      res.status(200).json({
        success: true,
        data: {
          ...reviewObj,
          currentUser: req.user,
          objectives: { stats: objectiveStats, items: objectiveItems },
          competencies: { stats: compStats, categories: competencyCategories, items: competencyItems },
          feedback,
          timeline
        }
      });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch review details" });
    }
  }

  static async submitReviewFeedback(req, res) {
    try {
      const { reviewId } = req.params;
      const { responses, isDraft, overallRating, comments } = req.body;
      const userId = req.user?._id;

      const review = await PerformanceReview.findById(reviewId);
      if (!review) return res.status(404).json({ success: false, message: "Review not found" });

      const result = await review.submitFeedback(userId, { responses, isDraft, overallRating, comments });

      // Return the result from the model method and end response
      res.status(200).json(result);
      return;
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to submit feedback", error: error.message });
    }
  }

  static async getMyReviews(req, res) {
    try {
      const userId = req.user?._id;
      if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

      const user = await userModel.findById(userId);
      if (!user) return res.status(404).json({ success: false, message: "User not found" });

      const employee = await Employee.findOne({ email: user.email }).populate("designation", "title");

      if (!employee) return res.status(404).json({ success: false, message: "Employee not found for this user" });

      const { cycleId } = req.query;
      const filter = {
        $or: [
          { employee: employee._id },
          { "reviewers.reviewer": userId }
        ],
        isArchived: false,
        status: { $ne: ReviewStatus.DRAFT }
      };

      if (cycleId && cycleId !== "all" && cycleId !== "[object Object]" && cycleId !== "undefined" && cycleId !== "null") {
        const [id, order] = cycleId.split('_');
        if (id && order && !isNaN(parseInt(order))) {
          try {
            filter.reviewCycleId = new mongoose.Types.ObjectId(id);
            filter.cycleOrder = parseInt(order);
          } catch (e) {
            console.error("Invalid cycle ID in my reviews", id);
          }
        }
      }

      const reviews = await PerformanceReview.find(filter)
        .populate("template", "templateName name")
        .populate("employee", "employeeName email designation designationLevel")
        .populate({
          path: "employee",
          populate: { path: "designation", select: "title" }
        })
        .populate("competencies.competency", "title category")
        .populate("primaryReviewer", "userName email")
        .populate("reviewers.reviewer", "userName email")
        .sort({ updatedAt: -1 });


      const plainReviews = reviews.map(review => review.toObject());

      const reviewerIds = [...new Set(plainReviews.flatMap(r =>
        r.reviewers?.map(rev => rev.reviewer?._id || rev.reviewer).filter(Boolean) || []
      ))];


      const usersById = reviewerIds.length > 0 ?
        await userModel.find(
          { _id: { $in: reviewerIds } },
          { email: 1, userName: 1 }
        ) : [];

      const userIdToEmailMap = usersById.reduce((acc, user) => {
        acc[user._id.toString()] = user.email;
        return acc;
      }, {});

      // Then get employees by those emails
      const userEmails = usersById.map(user => user.email).filter(Boolean);
      const employeesByEmail = userEmails.length > 0 ?
        await Employee.find(
          { email: { $in: userEmails } },
          { employeeName: 1, email: 1 }
        ) : [];

      const emailToEmployeeMap = employeesByEmail.reduce((acc, emp) => {
        acc[emp.email] = emp.employeeName;
        return acc;
      }, {});

      // Fetch performance settings for anonymity configuration
      const SettingsValidationService = require("../../services/SettingsValidationService");
      let anonymity = { peerReviewsAnonymousToEmployee: true, peerReviewsAnonymousToManager: false };
      try {
        const validatedSettings = await SettingsValidationService.getValidatedSettings();
        if (validatedSettings.reviews?.anonymity) {
          anonymity = validatedSettings.reviews.anonymity;
        }
      } catch (err) {
        // Fallback
      }

      const currentUserEmail = user.email?.toLowerCase().trim();

      // Enhance reviewer data with employee names and apply anonymity if required
      plainReviews.forEach(review => {
        const reviewEmployeeEmail = (review.employee?.email || "").toLowerCase().trim();
        const isEmployee = currentUserEmail && reviewEmployeeEmail && (currentUserEmail === reviewEmployeeEmail);
        const isManager = (review.primaryReviewer?._id || review.primaryReviewer)?.toString() === userId.toString();
        const isPeerAnonymized = (isEmployee && anonymity.peerReviewsAnonymousToEmployee) ||
                                 (isManager && anonymity.peerReviewsAnonymousToManager);

        const peerIdMap = new Map();
        if (isPeerAnonymized && review.reviewers) {
          let dummyCounter = 1;
          review.reviewers.forEach(rev => {
            if (rev.reviewerType === 'peer') {
              const realIdStr = (rev.reviewer?._id || rev.reviewer)?.toString();
              if (realIdStr) {
                const hexId = String(dummyCounter).padStart(24, '0');
                const dummyId = new mongoose.Types.ObjectId(hexId);
                peerIdMap.set(realIdStr, dummyId);
                dummyCounter++;
              }
            }
          });
        }

        if (review.reviewers) {
          review.reviewers.forEach(reviewer => {
            const isPeer = reviewer.reviewerType === 'peer';
            const maskIdentity = isPeer && isPeerAnonymized;

            if (maskIdentity) {
              const realIdStr = (reviewer.reviewer?._id || reviewer.reviewer)?.toString();
              const dummyId = peerIdMap.get(realIdStr);
              reviewer.reviewer = {
                _id: dummyId,
                userName: "Anonymous Peer",
                email: "",
                employeeName: "Anonymous Peer"
              };
            } else {
              const reviewerId = reviewer.reviewer?._id || reviewer.reviewer;
              const email = userIdToEmailMap[reviewerId];

              if (email && emailToEmployeeMap[email]) {
                if (typeof reviewer.reviewer === 'string') {
                  reviewer.reviewer = {
                    _id: reviewer.reviewer,
                    email: email,
                    employeeName: emailToEmployeeMap[email]
                  };
                } else {
                  if (reviewer.reviewer) {
                    reviewer.reviewer.employeeName = emailToEmployeeMap[email];
                  }
                }
              }
            }
          });
        }
      });

      reviews.length = 0;
      reviews.push(...plainReviews);

      const selfRefReviews = reviews.filter(r => r.employee?._id?.toString() === employee._id.toString());
      const peerRefReviews = reviews.filter(r => r.employee?._id?.toString() !== employee._id.toString());

      const stats = [
        { title: "Total Reviews", value: reviews.length.toString() },
        {
          title: "Completed",
          value: reviews.filter(r => {
            const myFeedback = r.reviewers.find(rev => (rev.reviewer?._id || rev.reviewer)?.toString() === userId.toString());
            return r.status === ReviewStatus.COMPLETED || r.status === ReviewStatus.CLOSED || myFeedback?.status === FeedbackStatus.SUBMITTED;
          }).length.toString()
        },
        {
          title: "In Progress",
          value: reviews.filter(r => {
            const myFeedback = r.reviewers.find(rev => (rev.reviewer?._id || rev.reviewer)?.toString() === userId.toString());
            return r.status !== ReviewStatus.COMPLETED && r.status !== ReviewStatus.CLOSED && r.status !== ReviewStatus.DRAFT && (myFeedback?.status === FeedbackStatus.IN_PROGRESS || myFeedback?.status === FeedbackStatus.DRAFT || !myFeedback?.status || myFeedback?.status === FeedbackStatus.PENDING);
          }).length.toString()
        }
      ];

      const detailedStats = {
        selfReview: {
          pending: selfRefReviews.filter(r => r.status === ReviewStatus.DRAFT).length,
          inProgress: selfRefReviews.filter(r => {
            const myFeedback = r.reviewers.find(rev => (rev.reviewer?._id || rev.reviewer)?.toString() === userId.toString());
            return r.status !== ReviewStatus.COMPLETED && r.status !== ReviewStatus.CLOSED && r.status !== ReviewStatus.DRAFT && (myFeedback?.status === FeedbackStatus.IN_PROGRESS || myFeedback?.status === FeedbackStatus.DRAFT || !myFeedback?.status || myFeedback?.status === FeedbackStatus.PENDING);
          }).length,
          submitted: selfRefReviews.filter(r => {
            const myFeedback = r.reviewers.find(rev => (rev.reviewer?._id || rev.reviewer)?.toString() === userId.toString());
            return r.status === ReviewStatus.COMPLETED || r.status === ReviewStatus.CLOSED || myFeedback?.status === FeedbackStatus.SUBMITTED;
          }).length,
        },
        peerReview: {
          assigned: peerRefReviews.length,
          inProgress: `${Math.round((peerRefReviews.filter(r => {
            const myFeedback = r.reviewers.find(rev => (rev.reviewer?._id || rev.reviewer)?.toString() === userId.toString());
            return r.status !== ReviewStatus.COMPLETED && r.status !== ReviewStatus.CLOSED && (myFeedback?.status === FeedbackStatus.IN_PROGRESS || !myFeedback?.status || myFeedback?.status === FeedbackStatus.PENDING);
          }).length / (peerRefReviews.length || 1)) * 100)}%`,
          submitted: peerRefReviews.filter(r => {
            const myFeedback = r.reviewers.find(rev => (rev.reviewer?._id || rev.reviewer)?.toString() === userId.toString());
            return r.status === ReviewStatus.COMPLETED || r.status === ReviewStatus.CLOSED || myFeedback?.status === FeedbackStatus.SUBMITTED;
          }).length,
        }
      };

      res.status(200).json({
        success: true,
        data: reviews,
        stats,
        detailedStats,
        employee,
        currentUser: user // Include user info (with _id)
      });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: "Failed to fetch your reviews", error: error.message });
    }
  }

  static async acknowledgeReview(req, res) {
    try {
      const { reviewId } = req.params;
      const { status, disputeReason, signature } = req.body;
      const userId = req.user._id;

      const review = await PerformanceReview.findById(reviewId);
      if (!review) return res.status(404).json({ success: false, message: "Review not found" });

      await review.acknowledgeReview(userId, { status, disputeReason, signature });

      res.status(200).json({ success: true, message: `Review ${status === 'accepted' ? 'acknowledged' : 'disputed'} successfully` });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: error.message || "Failed to acknowledge review" });
    }
  }

  static async resolveDispute(req, res) {
    try {
      const { reviewId } = req.params;
      const { resolution, resubmitForAcknowledgment } = req.body;
      const userId = req.user._id;

      const review = await PerformanceReview.findById(reviewId);
      if (!review) return res.status(404).json({ success: false, message: "Review not found" });

      await review.resolveDispute(userId, { resolution, resubmitForAcknowledgment });

      res.status(200).json({ success: true, message: "Dispute resolved successfully" });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: error.message || "Failed to resolve dispute" });
    }
  }

  static async markForAcknowledgment(req, res) {
    try {
      const { reviewId } = req.params;
      const userId = req.user._id;

      const review = await PerformanceReview.findById(reviewId);
      if (!review) return res.status(404).json({ success: false, message: "Review not found" });

      await review.markForAcknowledgment(userId);

      res.status(200).json({ success: true, message: "Review sent for acknowledgment" });
    } catch (error) {
      Logger.printError(error, req);
      res.status(500).json({ success: false, message: error.message || "Failed to send for acknowledgment" });
    }
  }
}

module.exports = PerformanceReviewController;
