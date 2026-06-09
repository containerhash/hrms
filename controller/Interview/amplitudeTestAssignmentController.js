const AmplitudeTestAssignment = require("../../model/Interview/AmplitudeTestAssignment");
const AmplitudeTest = require("../../model/Interview/AmplitudeTest");

// Assign a test to an applicant
const assignTest = async (req, res) => {
  try {
    const { testId, applicantId, deadline, maxAttempts, notes } = req.body;

    // Check if test exists
    const test = await AmplitudeTest.findById(testId);
    if (!test) {
      return res.status(404).json({ error: "Test not found" });
    }

    // Check if assignment already exists
    const existingAssignment = await AmplitudeTestAssignment.findOne({
      testId,
      applicantId,
      isActive: true,
    });

    if (existingAssignment) {
      return res
        .status(400)
        .json({ error: "Test already assigned to this applicant" });
    }

    // Create new assignment with assignedBy from the authenticated user
    const assignment = new AmplitudeTestAssignment({
      testId,
      applicantId,
      assignedBy: req.user.empId, // Using empId from the verified token
      deadline,
      maxAttempts: maxAttempts || test.maxAttempts,
      notes,
      assignedDate: new Date(),
    });

    await assignment.save();
    res.status(201).json(assignment);
  } catch (error) {
    console.error("Error in assignTest:", error);
    res.status(400).json({ error: error.message });
  }
};

// Get all assignments for a test
const getTestAssignments = async (req, res) => {
  try {
    const { testId } = req.params;
    const assignments = await AmplitudeTestAssignment.find({ testId })
      .populate("applicantId", "name email")
      .populate("assignedBy", "name email");
    res.json(assignments);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Get all assignments for an applicant
const getApplicantAssignments = async (req, res) => {
  try {
    const { applicantId } = req.params;
    const assignments = await AmplitudeTestAssignment.find({ applicantId })
      .populate("testId")
      .populate("assignedBy", "name email");
    res.json(assignments);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Update assignment status
const updateAssignmentStatus = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, notes } = req.body;

    const assignment = await AmplitudeTestAssignment.findById(id);
    if (!assignment) {
      return res.status(404).json({ error: "Assignment not found" });
    }

    assignment.status = status;
    if (notes) assignment.notes = notes;
    if (status === "in-progress") assignment.startTime = new Date();
    if (status === "completed") assignment.completionTime = new Date();

    await assignment.save();
    res.json(assignment);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Delete assignment
const deleteAssignment = async (req, res) => {
  try {
    const { id } = req.params;
    const assignment = await AmplitudeTestAssignment.findById(id);

    if (!assignment) {
      return res.status(404).json({ error: "Assignment not found" });
    }

    assignment.isActive = false;
    await assignment.save();
    res.json({ message: "Assignment deleted successfully" });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

module.exports = {
  assignTest,
  getTestAssignments,
  getApplicantAssignments,
  updateAssignmentStatus,
  deleteAssignment,
};
