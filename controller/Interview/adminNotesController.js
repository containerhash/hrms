const AdminNotes = require("../../model/Interview/AdminNotes");
const Interview = require("../../model/Interview/Interview");

// Create new admin notes for an interview
const createAdminNotes = async (req, res) => {
  try {
    const interviewId = Number(req.params.id);
    if (isNaN(interviewId)) {
      return res.status(400).json({ error: "Invalid interview ID format" });
    }
    
    const { 
      summary,
      strengths,
      weaknesses,
      focusAreas,
      suggestedQuestions,
      overallRating,
      tags,
      comments
    } = req.body;
    // Get the employee ID from req.user.empId set by the verifyToken middleware
    if (!req.user || !req.user.empId) {
      return res.status(401).json({ error: "User not properly authenticated" });
    }
    const createdBy = req.user.empId; // Use empId instead of _id




    // Validate overallRating
    if (overallRating < 1 || overallRating > 5) {
      return res.status(400).json({ error: "Overall rating must be between 1 and 5" });
    }

    const adminNotes = new AdminNotes({
      interviewId,
      summary,
      strengths,
      weaknesses,
      focusAreas,
      suggestedQuestions,
      overallRating,
      tags,
      comments,
      createdBy,
    });

    await adminNotes.save();
    res.status(201).json(adminNotes);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Get all admin notes for an interview
const getAdminNotesByInterview = async (req, res) => {
  try {
    const interviewId = Number(req.params.id);
    if (isNaN(interviewId)) {
      return res.status(400).json({ error: "Invalid interview ID format" });
    }



    const adminNotes = await AdminNotes.find({ interviewId })
      .populate([{
        path: "createdBy",
        select: "name email"
      }, {
        path: "lastModifiedBy",
        select: "name email"
      }])
      .sort({ createdAt: -1 });
    res.json(adminNotes);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Get admin notes by ID
const getAdminNotesById = async (req, res) => {
  try {
    const adminNotes = await AdminNotes.findById(req.params.id)
      .populate([{
        path: "createdBy",
        select: "name email"
      }, {
        path: "lastModifiedBy",
        select: "name email"
      }]);
    if (!adminNotes) {
      return res.status(404).json({ error: "Admin notes not found" });
    }
    res.json(adminNotes);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Update admin notes
const updateAdminNotes = async (req, res) => {
  try {
    const interviewId = Number(req.params.id);
    if (isNaN(interviewId)) {
      return res.status(400).json({ error: "Invalid interview ID format" });
    }

    // First find the interview to get its _id
    const interview = await Interview.findOne({ interviewId });
    if (!interview) {
      return res.status(404).json({ error: "Interview not found" });
    }

    // Find admin notes using the interview's MongoDB _id
    const adminNotes = await AdminNotes.findOne({ interviewId: interview._id });
    if (!adminNotes) {
      return res.status(404).json({ error: "Admin notes not found" });
    }

    // Validate overallRating if provided
    if (req.body.overallRating && (req.body.overallRating < 1 || req.body.overallRating > 5)) {
      return res.status(400).json({ error: "Overall rating must be between 1 and 5" });
    }

    // Update fields
    const updateFields = [
      'summary',
      'strengths',
      'weaknesses',
      'focusAreas',
      'suggestedQuestions',
      'overallRating',
      'tags',
      'comments'
    ];

    updateFields.forEach(field => {
      if (req.body[field] !== undefined) {
        adminNotes[field] = req.body[field];
      }
    });

    adminNotes.lastModifiedBy = req.user._id;
    await adminNotes.save();
    res.json(adminNotes);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Delete admin notes
const deleteAdminNotes = async (req, res) => {
  try {
    const adminNotes = await AdminNotes.findById(req.params.id);
    if (!adminNotes) {
      return res.status(404).json({ error: "Admin notes not found" });
    }

    await adminNotes.deleteOne();
    res.status(204).send();
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

module.exports = {
  createAdminNotes,
  getAdminNotesByInterview,
  getAdminNotesById,
  updateAdminNotes,
  deleteAdminNotes,
};
