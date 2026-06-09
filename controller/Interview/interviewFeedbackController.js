const InterviewFeedback = require("../../model/Interview/InterviewFeedback");
const Interview = require("../../model/Interview/Interview");
const { Employee } = require("../../model/Employee/Employee");

const calculateOverallRating = (feedback) => {
  let totalScore = 0;
  let totalCount = 0;

  // Technical skills: Poor (0), Ok (5), Great (10)
  if (feedback.technicalSkills && feedback.technicalSkills.length > 0) {
    feedback.technicalSkills.forEach((q) => {
      if (q.rating === "Great") { totalScore += 10; totalCount++; }
      else if (q.rating === "Ok") { totalScore += 5; totalCount++; }
      else if (q.rating === "Poor") { totalScore += 0; totalCount++; }
    });
  }

  // Candidate assessment: VS (10), S (5), NS (0)
  if (feedback.candidateAssessment && feedback.candidateAssessment.length > 0) {
    feedback.candidateAssessment.forEach((item) => {
      if (item.rating === "VS") { totalScore += 10; totalCount++; }
      else if (item.rating === "S") { totalScore += 5; totalCount++; }
      else if (item.rating === "NS") { totalScore += 0; totalCount++; }
    });
  }

  if (totalCount === 0) return null;

  return Math.round(totalScore / totalCount);
};

const findInterview = async (id) => {
  if (!id) return null;

  let interview;
  const idString = String(id);

  // Try to find by MongoDB _id if it's a valid ObjectId format
  if (/^[0-9a-fA-F]{24}$/.test(idString)) {
    interview = await Interview.findById(id);
    if (interview) return interview;
  }

  // Fallback: try to find by interviewId (number field)
  const idNumber = parseInt(idString, 10);
  if (!isNaN(idNumber)) {
    interview = await Interview.findOne({ interviewId: idNumber });
  }

  return interview || null;
};

const saveCandidateAssessment = async (req, res) => {
  try {
    const { interviewId, applicantId, interviewerId, assessments } = req.body;

    // Validate required fields
    if (
      !interviewId ||
      !interviewerId ||
      !Array.isArray(assessments) ||
      assessments.length === 0
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Interview ID, interviewer ID, and assessments array are required",
      });
    }

    // Verify interview exists
    const interview = await findInterview(interviewId);
    if (!interview) {
      return res.status(404).json({
        success: false,
        message: "Interview not found",
      });
    }

    // Verify interviewer exists
    const interviewer = await Employee.findById(interviewerId);
    if (!interviewer) {
      return res.status(404).json({
        success: false,
        message: "Interviewer not found",
      });
    }

    // Find existing feedback or create new one
    let feedback = await InterviewFeedback.findOne({
      interviewId: interview._id,
      interviewerId,
    });

    if (!feedback) {
      feedback = new InterviewFeedback({
        interviewId: interview._id,
        applicantId,
        interviewerId,
        candidateAssessment: assessments,
      });
    } else {
      feedback.candidateAssessment = assessments;
    }

    // Auto-calculate overallRating if no final recommendation has been made yet
    if (!feedback.finalReview?.recommendation) {
      const calculatedRating = calculateOverallRating(feedback);
      if (calculatedRating !== null) {
        if (!feedback.finalReview) feedback.finalReview = {};
        feedback.finalReview.overallRating = calculatedRating;
      }
    }

    await feedback.save();

    res.status(200).json({
      success: true,
      message: "Candidate assessment saved successfully",
      data: feedback,
    });
  } catch (error) {
    console.error("Error saving candidate assessment:", error);
    res.status(500).json({
      success: false,
      message: "Failed to save candidate assessment",
      error: error.message,
    });
  }
};

const saveTechnicalSkills = async (req, res) => {
  try {
    const { interviewId, applicantId, interviewerId, questions } = req.body;

    // Validate required fields
    if (!interviewId || !interviewerId || !Array.isArray(questions)) {
      return res.status(400).json({
        success: false,
        message:
          "Interview ID, interviewer ID, and questions array are required",
      });
    }

    // Filter out empty questions and validate others
    const validQuestions = questions.filter(
      (q) => q.question && q.question.trim() !== ""
    );

    if (questions.length > 0 && validQuestions.length === 0) {
      return res.status(400).json({
        success: false,
        message: "At least one valid question is required",
      });
    }

    // Verify interview exists
    const interview = await findInterview(interviewId);
    if (!interview) {
      return res.status(404).json({
        success: false,
        message: "Interview not found",
      });
    }

    // Find existing feedback or create new one
    let feedback = await InterviewFeedback.findOne({
      interviewId: interview._id,
      interviewerId,
    });

    if (!feedback) {
      feedback = new InterviewFeedback({
        interviewId: interview._id,
        applicantId,
        interviewerId,
        technicalSkills: validQuestions,
      });
    } else {
      feedback.technicalSkills = validQuestions;
    }

    // Auto-calculate overallRating if no final recommendation has been made yet
    if (!feedback.finalReview?.recommendation) {
      const calculatedRating = calculateOverallRating(feedback);
      if (calculatedRating !== null) {
        if (!feedback.finalReview) feedback.finalReview = {};
        feedback.finalReview.overallRating = calculatedRating;
      }
    }

    await feedback.save();

    res.status(200).json({
      success: true,
      message: "Technical skills assessment saved successfully",
      data: feedback,
    });
  } catch (error) {
    console.error("Error saving technical skills assessment:", error);
    res.status(500).json({
      success: false,
      message: "Failed to save technical skills assessment",
      error: error.message,
    });
  }
};

const saveFinalReview = async (req, res) => {
  try {
    const {
      interviewId,
      applicantId,
      interviewerId,
      overallRating,
      additionalComments,
      recommendation,
    } = req.body;

    // Validate required fields
    if (
      !interviewId ||
      !interviewerId ||
      overallRating === undefined ||
      !recommendation
    ) {
      return res.status(400).json({
        success: false,
        message:
          "Interview ID, interviewer ID, overall rating, and recommendation are required",
      });
    }

    // Validate rating is within acceptable range
    if (overallRating < 1 || overallRating > 10) {
      return res.status(400).json({
        success: false,
        message: "Overall rating must be between 1 and 10",
      });
    }

    // Verify interview exists
    const interview = await findInterview(interviewId);
    if (!interview) {
      return res.status(404).json({
        success: false,
        message: "Interview not found",
      });
    }

    // Find existing feedback or create new one
    let feedback = await InterviewFeedback.findOne({
      interviewId: interview._id,
      interviewerId,
    });

    if (!feedback) {
      feedback = new InterviewFeedback({
        interviewId: interview._id,
        applicantId,
        interviewerId,
        finalReview: {
          overallRating,
          additionalComments: additionalComments || "",
          recommendation,
        },
      });
    } else {
      feedback.finalReview = {
        overallRating,
        additionalComments: additionalComments || "",
        recommendation,
      };
    }

    await feedback.save();

    res.status(200).json({
      success: true,
      message: "Final review saved successfully",
      data: feedback,
    });
  } catch (error) {
    console.error("Error saving final review:", error);
    res.status(500).json({
      success: false,
      message: "Failed to save final review",
      error: error.message,
    });
  }
};

const getTechnicalSkillsByApplicant = async (req, res) => {
  try {
    const { applicantId } = req.params;

    if (!applicantId) {
      return res.status(400).json({
        success: false,
        message: "Applicant ID is required",
      });
    }

    // Validate ObjectId
    if (!/^[0-9a-fA-F]{24}$/.test(applicantId)) {
      return res.status(200).json({
        success: true,
        message: "No technical skills found for this applicant (Invalid ID format)",
        data: { applicantId, assessments: [], totalAssessments: 0 }
      });
    }

    // Find all feedback for this applicant
    const feedbacks = await InterviewFeedback.find({
      applicantId,
      technicalSkills: { $exists: true, $not: { $size: 0 } },
    })
      .populate({
        path: "interviewId",
        select: "interviewId scheduledDate jobId",
        model: "interviewModel",
        populate: {
          path: "jobId",
          select: "title",
          model: "jobModel",
        },
      })
      .populate({
        path: "interviewerId",
        select: "employeeName email",
        model: "Employee",
      });

    if (!feedbacks || feedbacks.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No technical skills assessments found for this applicant",
      });
    }

    // Format the response
    const assessments = feedbacks.map((feedback) => ({
      interviewId: feedback.interviewId?._id,
      interviewDetails: feedback.interviewId,
      technicalSkills: feedback.technicalSkills,
      interviewer: feedback.interviewerId,
      submittedAt: feedback.updatedAt,
    }));

    res.status(200).json({
      success: true,
      message: "Technical skills assessments retrieved successfully",
      data: {
        applicantId,
        assessments,
        totalAssessments: assessments.length,
      },
    });
  } catch (error) {
    console.error("Error retrieving technical skills assessments:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve technical skills assessments",
      error: error.message,
    });
  }
};

const getFinalReviewByApplicant = async (req, res) => {
  try {
    const { applicantId } = req.params;

    if (!applicantId) {
      return res.status(400).json({
        success: false,
        message: "Applicant ID is required",
      });
    }

    // Validate ObjectId
    if (!/^[0-9a-fA-F]{24}$/.test(applicantId)) {
      return res.status(200).json({
        success: true,
        message: "No final reviews found for this applicant (Invalid ID format)",
        data: { applicantId, reviews: [], totalReviews: 0 }
      });
    }

    // Find all feedback for this applicant with final reviews
    const feedbacks = await InterviewFeedback.find({
      applicantId,
      finalReview: { $exists: true, $ne: null },
    })
      .populate({
        path: "interviewId",
        select: "interviewId scheduledDate jobId",
        model: "interviewModel",
        populate: {
          path: "jobId",
          select: "title",
          model: "jobModel",
        },
      })
      .populate({
        path: "interviewerId",

        select: "employeeName email",

       

        model: "Employee",
      });

    if (!feedbacks || feedbacks.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No final reviews found for this applicant",
      });
    }

    // Format the response
    const reviews = feedbacks.map((feedback) => ({
      interviewId: feedback.interviewId?._id,
      interviewDetails: feedback.interviewId,
      finalReview: feedback.finalReview,
      interviewer: feedback.interviewerId,
      submittedAt: feedback.updatedAt,
    }));

    res.status(200).json({
      success: true,
      message: "Final reviews retrieved successfully",
      data: {
        applicantId,
        reviews,
        totalReviews: reviews.length,
      },
    });
  } catch (error) {
    console.error("Error retrieving final reviews:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve final reviews",
      error: error.message,
    });
  }
};

const getCandidateAssessmentByApplicant = async (req, res) => {
  try {
    const { applicantId } = req.params;

    if (!applicantId) {
      return res.status(400).json({
        success: false,
        message: "Applicant ID is required",
      });
    }

    // Validate ObjectId
    if (!/^[0-9a-fA-F]{24}$/.test(applicantId)) {
      return res.status(200).json({
        success: true,
        message: "No candidate assessments found for this applicant (Invalid ID format)",
        data: { applicantId, assessments: [], totalAssessments: 0 }
      });
    }

    const feedbacks = await InterviewFeedback.find({
      applicantId,
      candidateAssessment: { $exists: true, $not: { $size: 0 } },
    })
      .populate({
        path: "interviewId",
        select: "interviewId scheduledDate jobId",
        model: "interviewModel",
        populate: {
          path: "jobId",
          select: "title",
          model: "jobModel",
        },
      })
      .populate({
        path: "interviewerId",

        select: "employeeName email",

        

        model: "Employee",
      });

    if (!feedbacks || feedbacks.length === 0) {
      return res.status(404).json({
        success: false,
        message: "No candidate assessments found for this applicant",
      });
    }

    const assessments = feedbacks.map((feedback) => ({
      interviewId: feedback.interviewId?._id,
      interviewDetails: feedback.interviewId,
      candidateAssessment: feedback.candidateAssessment,
      interviewer: feedback.interviewerId,
      submittedAt: feedback.updatedAt,
    }));

    res.status(200).json({
      success: true,
      message: "Candidate assessments retrieved successfully",
      data: {
        applicantId,
        assessments,
        totalAssessments: assessments.length,
      },
    });
  } catch (error) {
    console.error("Error retrieving candidate assessments:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve candidate assessments",
      error: error.message,
    });
  }
};

const getFeedbackByInterview = async (req, res) => {
  try {
    const { interviewId, interviewerId } = req.params;

    if (!interviewId || !interviewerId) {
      return res.status(400).json({
        success: false,
        message: "Interview ID and interviewer ID are required",
      });
    }

    const interview = await findInterview(interviewId);
    if (!interview) {
      return res.status(404).json({
        success: false,
        message: "Interview not found",
      });
    }

    const feedback = await InterviewFeedback.findOne({
      interviewId: interview._id,
      interviewerId,
    });

    if (!feedback) {
      return res.status(200).json({
        success: true,
        message: "No feedback found for this interview and interviewer",
        data: null,
      });
    }

    res.status(200).json({
      success: true,
      message: "Feedback retrieved successfully",
      data: feedback,
    });
  } catch (error) {
    console.error("Error retrieving feedback by interview:", error);
    res.status(500).json({
      success: false,
      message: "Failed to retrieve feedback",
      error: error.message,
    });
  }
};

module.exports = {
  saveCandidateAssessment,
  saveTechnicalSkills,
  saveFinalReview,
  getTechnicalSkillsByApplicant,
  getFinalReviewByApplicant,
  getCandidateAssessmentByApplicant,
  getFeedbackByInterview,
};
