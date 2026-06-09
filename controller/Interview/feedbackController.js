const Feedback = require("../../model/Interview/Feedback");

const createFeedback = async (req, res) => {
  try {
    const { scheduleId } = req.body;
    // Check for duplicate feedback
    const existingFeedback = await Feedback.findOne({
      scheduleId,
    });

    if (existingFeedback) {
      return res.status(400).json({
        error: "Feedback for this interview and interviewer already exists.",
      });
    }
    const feedback = await Feedback.create(req.body);
    res.status(201).json(feedback);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

const getAllFeedbacks = async (req, res) => {
  try {
    const feedbacks = await Feedback.find().populate({
      path: "scheduleId",
      populate: [
        { path: "interviewId", select: "applicantId jobId interviewRound" },
        { path: "interviewerId", select: "name email" },
      ],
    });
    res.status(200).json(feedbacks);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

const getFeedbackByInterview = async (req, res) => {
  try {
    const feedback = await Feedback.find({
      interviewId: req.params.interviewId,
    }).populate({
      path: "scheduleId",
      populate: [
        { path: "interviewId", select: "applicantId jobId interviewRound" },
        { path: "interviewerId", select: "name email" },
      ],
    });
    if (!feedback.length)
      return res.status(404).json({ message: "No feedback found" });

    res.status(200).json(feedback);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

const updateFeedback = async (req, res) => {
  try {
    const feedback = await Feedback.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
    });
    if (!feedback)
      return res.status(404).json({ message: "Feedback not found" });

    res.status(200).json(feedback);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

const deleteFeedback = async (req, res) => {
  try {
    const feedback = await Feedback.findByIdAndDelete(req.params.id);
    if (!feedback)
      return res.status(404).json({ message: "Feedback not found" });

    res.status(200).json({ message: "Feedback deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

const archiveFeedback = async (req, res) => {
  try {
    const feedback = await Feedback.findByIdAndUpdate(
      req.params.id,
      { isArchived: true },
      { new: true }
    );
    if (!feedback)
      return res.status(404).json({ message: "Feedback not found" });
    res.status(200).json(feedback);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

module.exports = {
  createFeedback,
  getAllFeedbacks,
  getFeedbackByInterview,
  updateFeedback,
  deleteFeedback,
  archiveFeedback,
};
