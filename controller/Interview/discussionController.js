const InterviewDiscussion = require("../../model/Interview/InterviewDiscussion");
const Interview = require("../../model/Interview/Interview");

// Create a new comment/discussion message
const createComment = async (req, res) => {
  try {
    const { interviewId, applicantId, content } = req.body;

    if (!interviewId || !applicantId || !content) {
      return res.status(400).json({ error: "Missing required fields" });
    }

    if (!req.user || !req.user.empId) {
      return res.status(401).json({ error: "User not properly authenticated" });
    }

    const senderId = req.user.empId;

    // Create discussion comment
    const discussion = new InterviewDiscussion({
      interviewId,
      applicantId,
      senderId,
      content,
      seenBy: [
        {
          userId: senderId,
          seenAt: new Date(),
        },
      ],
    });

    await discussion.save();

    // Populate sender details for immediate response
    const populated = await InterviewDiscussion.findById(discussion._id)
      .populate("senderId", "employeeName email")
      .populate("seenBy.userId", "employeeName email");

    res.status(201).json(populated);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Retrieve all comments/discussions for an interview
const getCommentsByInterview = async (req, res) => {
  try {
    const { interviewId } = req.params;

    if (!interviewId) {
      return res.status(400).json({ error: "Missing interviewId parameter" });
    }

    const comments = await InterviewDiscussion.find({ interviewId })
      .populate("senderId", "employeeName email")
      .populate("seenBy.userId", "employeeName email")
      .sort({ createdAt: 1 }); // Sort by chronological order

    res.json(comments);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Mark all unseen comments for a given interview as seen by the current user
const markCommentsAsSeen = async (req, res) => {
  try {
    const { interviewId } = req.params;

    if (!interviewId) {
      return res.status(400).json({ error: "Missing interviewId parameter" });
    }

    if (!req.user || !req.user.empId) {
      return res.status(401).json({ error: "User not properly authenticated" });
    }

    const userId = req.user.empId;

    // Find all comments in this interview where the current user hasn't seen it yet
    // That means userId is NOT in seenBy.userId
    const result = await InterviewDiscussion.updateMany(
      {
        interviewId,
        "seenBy.userId": { $ne: userId },
      },
      {
        $push: {
          seenBy: {
            userId,
            seenAt: new Date(),
          },
        },
      }
    );

    res.json({ success: true, modifiedCount: result.modifiedCount });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

module.exports = {
  createComment,
  getCommentsByInterview,
  markCommentsAsSeen,
};
