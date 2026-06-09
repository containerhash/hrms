const PredefinedQuestions = require("../../model/Interview/PredefinedQuestions");

// Create new predefined questions set
const createPredefinedQuestions = async (req, res) => {
  try {
    const { title, description, questions, interviewId } = req.body;
    
    // Get the employee ID from req.user.empId set by the verifyToken middleware
    if (!req.user || !req.user.empId) {
      return res.status(401).json({ error: "User not properly authenticated" });
    }

    const createdBy = req.user.empId; // Use empId instead of _id

    const predefinedQuestions = new PredefinedQuestions({
      title,
      description,
      questions,
      interviewId,
      createdBy,
    });

    await predefinedQuestions.save();
    res.status(201).json(predefinedQuestions);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Get all predefined questions sets
const getAllPredefinedQuestions = async (req, res) => {
  try {
    const predefinedQuestions = await PredefinedQuestions.find()
      .populate("createdBy", "name email")
      .sort({ createdAt: -1 });
    res.json(predefinedQuestions);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Get predefined questions by interview ID
const getPredefinedQuestionsByInterviewId = async (req, res) => {
  try {
    const predefinedQuestions = await PredefinedQuestions.find({ 
      interviewId: req.params.interviewId,
      active: true 
    }).populate("createdBy", "name email");
    
    if (!predefinedQuestions || predefinedQuestions.length === 0) {
      return res.status(404).json({ error: "No predefined questions found for this interview" });
    }
    res.json(predefinedQuestions);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Get predefined questions set by ID
const getPredefinedQuestionsById = async (req, res) => {
  try {
    const predefinedQuestions = await PredefinedQuestions.findById(req.params.id)
      .populate("createdBy", "name email");
    if (!predefinedQuestions) {
      return res.status(404).json({ error: "Predefined questions not found" });
    }
    res.json(predefinedQuestions);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Update predefined questions set
const updatePredefinedQuestions = async (req, res) => {
  try {
    const predefinedQuestions = await PredefinedQuestions.findById(req.params.id);
    if (!predefinedQuestions) {
      return res.status(404).json({ error: "Predefined questions not found" });
    }

    Object.assign(predefinedQuestions, req.body);
    await predefinedQuestions.save();
    res.json(predefinedQuestions);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Delete predefined questions set
const deletePredefinedQuestions = async (req, res) => {
  try {
    const predefinedQuestions = await PredefinedQuestions.findById(req.params.id);
    if (!predefinedQuestions) {
      return res.status(404).json({ error: "Predefined questions not found" });
    }

    await predefinedQuestions.deleteOne();
    res.status(204).send();
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

module.exports = {
  createPredefinedQuestions,
  getAllPredefinedQuestions,
  getPredefinedQuestionsById,
  getPredefinedQuestionsByInterviewId,
  updatePredefinedQuestions,
  deletePredefinedQuestions,
};
