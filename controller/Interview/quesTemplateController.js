const QuestionTemplate = require("../../model/Interview/QuestionTemplate");

// Create Question Template
const createQuestionTemplate = async (req, res) => {
  try {
    const { templateName, interviewRound, questions, notes } = req.body;
    const createdBy = req.user.empId || req.user.id || req.user._id; // Use Employee ID from auth middleware

    const template = await QuestionTemplate.create({
      templateName,
      interviewRound,
      questions,
      notes,
      createdBy,
    });

    res.status(201).json(template);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Get All Templates
const getAllQuestionTemplates = async (req, res) => {
  try {
    const templates = await QuestionTemplate.find({
      createdBy: req.user.empId || req.user.id || req.user._id,
    }).populate("createdBy");
    res.status(200).json(templates);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Get Templates by Interview Round
const getTemplatesByRound = async (req, res) => {
  try {
    const templates = await QuestionTemplate.find({
      interviewRound: req.params.round,
      createdBy: req.user.empId || req.user.id || req.user._id,
    }).populate("createdBy");
    res.status(200).json(templates);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Update Template
const updateQuestionTemplate = async (req, res) => {
  try {
    const template = await QuestionTemplate.findByIdAndUpdate(
      req.params.id,
      req.body,
      { new: true }
    );
    if (!template)
      return res.status(404).json({ message: "Template not found" });
    res.status(200).json(template);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Delete Template
const deleteQuestionTemplate = async (req, res) => {
  try {
    await QuestionTemplate.findByIdAndDelete(req.params.id);
    res.status(200).json({ message: "Template deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

module.exports = {
  createQuestionTemplate,
  getAllQuestionTemplates,
  getTemplatesByRound,
  updateQuestionTemplate,
  deleteQuestionTemplate,
};
