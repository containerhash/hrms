const applicantModel = require("../../model/Jobs/Applicant");
const jobModel = require("../../model/Jobs/Job");
const Interview = require("../../model/Interview/Interview");
const feedbackModel = require("../../model/Interview/Feedback");
const PredefinedQuestions = require("../../model/Interview/PredefinedQuestions");
const AdminNotes = require("../../model/Interview/AdminNotes");

const ResumeRankingModel = require("../../model/ResumeRanking/ResumeRanking");

const getApplicantProfileById = async (req, res) => {
  try {
    // Find the applicant by ID
    let applicant = await applicantModel.findById(req.params.id).lean();
    if (!applicant) {
      return res.status(404).json({ message: "Applicant not found" });
    }

    // Manually populate jobId since it's stored as string
    if (applicant.jobId) {
      const job = await jobModel.findById(applicant.jobId).lean();
      applicant.jobId = job
        ? { _id: job._id, title: job.title }
        : { _id: applicant.jobId, title: applicant.position || "Unknown Position" };
    }

    // Find all resume rankings for this applicant
    const resumeRanking = await ResumeRankingModel.find({
      applicantID: applicant._id.toString(),
    }).lean();

    // Find all applicants with the same email OR phone number
    let relatedApplicants = await applicantModel
      .find({
        $or: [{ email: applicant.email }, { phone: applicant.phone }],
        _id: { $ne: applicant._id },
      })
      .lean();

    // Fetch interviews and feedback for related applicants
    const relatedApplicantsWithData = await Promise.all(
      relatedApplicants.filter(r => r && r._id).map(async (r) => {
        // Populate jobId for related applicants
        if (r.jobId) {
          const job = await jobModel.findById(r.jobId).lean();
          r.jobId = job
            ? { _id: job._id, title: job.title }
            : { _id: r.jobId, title: r.position || "Unknown Position" };
        }

        // Fetch interviews for this related applicant
        const interviews = await Interview.find({ applicantId: r._id })
          .populate("interviewerId", "employeeName")
          .lean();

        // Fetch feedback for these interviews
        const interviewsWithFeedback = await Promise.all(
          interviews.map(async (interview) => {
            const feedback = await feedbackModel
              .findOne({
                scheduleId: interview._id,
                isArchived: false,
              })
              .lean();
            return { ...interview, feedback };
          })
        );

        // Fetch resume ranking for this related applicant
        const resumeRanking = await ResumeRankingModel.find({
          applicantID: r._id.toString(),
        }).lean();

        return {
          ...r,
          interviews: interviewsWithFeedback,
          resumeRanking,
        };
      })
    );

    // Find all interviews for the main applicant's CURRENT job only and exclude archived/merged ones
    const interviews = await Interview.find({
      applicantId: applicant._id,
      jobId: applicant.jobId,
      isArchived: { $ne: true },
    })
      .populate("interviewerId", "employeeName") // Populate interviewer names
      .exec();

    // Prepare response data with applicant, resume ranking and related applicants
    const responseData = {
      applicant: {
        ...applicant,
        resumeRanking,
      },
      relatedApplicants: relatedApplicantsWithData,
      interviews: [],
    };

    if (interviews && interviews.length > 0) {
      // For each interview, fetch related data
      const interviewDetails = await Promise.all(
        interviews.map(async (interview) => {
          // Fetch predefined questions related to the interview
          const predefinedQuestions = await PredefinedQuestions.find({
            interviewId: interview.interviewId,
            active: true,
          }).populate("createdBy", "employeeName email");

          // Fetch admin notes related to the interview
          const adminNotes = await AdminNotes.findOne({
            interviewId: interview.interviewId,
          });

          // Fetch feedback related to the interview if available
          const feedback = await feedbackModel
            .findOne({
              scheduleId: interview._id,
              isArchived: false,
            })
            .exec();

          return {
            ...interview.toObject(),
            predefinedQuestions: predefinedQuestions || [],
            adminNotes: adminNotes || null,
            feedback: feedback || null,
          };
        })
      );
      responseData.interviews = interviewDetails;
    }

    // Return the response with all the data
    return res.status(200).json(responseData);
  } catch (error) {
    console.error(error);
    return res
      .status(500)
      .json({ message: "Server error", error: error.message });
  }
};

module.exports = {
  getApplicantProfileById,
};
