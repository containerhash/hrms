const AmplitudeTest = require("../../model/Interview/AmplitudeTest");
const InterviewDetails = require("../../model/Interview/InterviewDetails");

// Create Amplitude Test
const createAmplitudeTest = async (req, res) => {
  try {
    const {
      testName,
      variant,
      parameters,
      startDate,
      endDate,
      affectedInterviews,
    } = req.body;
    const createdBy = req.user._id;

    // Validate affected interviews exist
    const interviews = await InterviewDetails.find({
      _id: { $in: affectedInterviews },
    });
    if (interviews.length !== affectedInterviews.length) {
      return res.status(400).json({ error: "Invalid interview IDs provided" });
    }

    const test = await AmplitudeTest.create({
      testName,
      variant,
      parameters,
      startDate,
      endDate,
      affectedInterviews,
      createdBy,
    });

    res.status(201).json(test);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Get All Tests
const getAllAmplitudeTests = async (req, res) => {
  try {
    const tests = await AmplitudeTest.find().populate(
      "affectedInterviews createdBy"
    );
    res.status(200).json(tests);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Get Tests by Status (Active/Expired)
const getTestsByStatus = async (req, res) => {
  try {
    const today = new Date();
    let query = {};

    if (req.params.status === "active") {
      query = { startDate: { $lte: today }, endDate: { $gte: today } };
    } else if (req.params.status === "expired") {
      query = { endDate: { $lt: today } };
    }

    const tests =
      await AmplitudeTest.find(query).populate("affectedInterviews");
    res.status(200).json(tests);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Update Test
const updateAmplitudeTest = async (req, res) => {
  try {
    const test = await AmplitudeTest.findByIdAndUpdate(
      req.params.id,
      req.body,
      {
        new: true,
      }
    );
    if (!test) return res.status(404).json({ message: "Test not found" });
    res.status(200).json(test);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Delete Test
const deleteAmplitudeTest = async (req, res) => {
  try {
    await AmplitudeTest.findByIdAndDelete(req.params.id);
    res.status(200).json({ message: "Test deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

module.exports = {
  createAmplitudeTest,
  getAllAmplitudeTests,
  getTestsByStatus,
  updateAmplitudeTest,
  deleteAmplitudeTest,
};
