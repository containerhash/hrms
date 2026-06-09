const AmplitudeTest = require("../../model/Interview/AmplitudeTest");
const AmplitudeTestResult = require("../../model/Interview/AmplitudeTestResult");

// Create a new amplitude test
const createAmplitudeTest = async (req, res) => {
  try {
    const test = new AmplitudeTest({
      ...req.body,
      createdBy: req.user._id,
    });
    await test.save();
    res.status(201).json(test);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Get all amplitude tests
const getAllAmplitudeTests = async (req, res) => {
  try {
    const tests = await AmplitudeTest.find()
      .populate("createdBy", "employeeName")
      .sort({ createdAt: -1 });
    res.status(200).json(tests);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Get a single amplitude test by ID
const getAmplitudeTestById = async (req, res) => {
  try {
    const test = await AmplitudeTest.findById(req.params.id).populate(
      "createdBy",
      "employeeName"
    );
    if (!test) {
      return res.status(404).json({ message: "Test not found" });
    }
    res.status(200).json(test);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Update an amplitude test
const updateAmplitudeTest = async (req, res) => {
  try {
    const test = await AmplitudeTest.findById(req.params.id);
    if (!test) {
      return res.status(404).json({ message: "Test not found" });
    }
    Object.assign(test, req.body);
    await test.save();
    res.status(200).json(test);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Delete an amplitude test
const deleteAmplitudeTest = async (req, res) => {
  try {
    const test = await AmplitudeTest.findById(req.params.id);
    if (!test) {
      return res.status(404).json({ message: "Test not found" });
    }
    await test.remove();
    res.status(200).json({ message: "Test deleted successfully" });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Submit test result
const submitTestResult = async (req, res) => {
  try {
    const result = new AmplitudeTestResult({
      ...req.body,
      evaluatorId: req.user._id,
    });
    await result.save();
    res.status(201).json(result);
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
};

// Get all test results
const getAllTestResults = async (req, res) => {
  try {
    const results = await AmplitudeTestResult.find()
      .populate("testId", "testName testType")
      .populate("applicantId", "fullName")
      .populate("evaluatorId", "employeeName")
      .sort({ createdAt: -1 });
    res.status(200).json(results);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Get test result by ID
const getTestResultById = async (req, res) => {
  try {
    const result = await AmplitudeTestResult.findById(req.params.id)
      .populate("testId", "testName testType")
      .populate("applicantId", "fullName")
      .populate("evaluatorId", "employeeName");
    if (!result) {
      return res.status(404).json({ message: "Result not found" });
    }
    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

// Update test result
const updateTestResult = async (req, res) => {
  try {
    const result = await AmplitudeTestResult.findById(req.params.id);
    if (!result) {
      return res.status(404).json({ message: "Result not found" });
    }
    Object.assign(result, req.body);
    await result.save();
    res.status(200).json(result);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
};

module.exports = {
  createAmplitudeTest,
  getAllAmplitudeTests,
  getAmplitudeTestById,
  updateAmplitudeTest,
  deleteAmplitudeTest,
  submitTestResult,
  getAllTestResults,
  getTestResultById,
  updateTestResult,
};
