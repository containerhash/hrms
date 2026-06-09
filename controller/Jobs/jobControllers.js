const jobModel = require("../../model/Jobs/Job");
const Logger = require("./../../../logger")("jobControllers.js");

const createJob = async (req, res) => {
  try {
    const job = new jobModel(req.body);
    await job.save();
    res.status(201).json({ message: "Job Created", job });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).send(e);
  }
};

const getJobs = async (req, res) => {
  try {
    const allJobs = await jobModel.find({}).sort({ createdAt: -1 });
    const jobs = allJobs.filter((item) => item.status === "open");
    const Count = await jobModel.countDocuments({});
    res.status(200).json({ message: "Jobs Fetched Successful", jobs, Count });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getJobsAdmin = async (req, res) => {
  try {
    const jobs = await jobModel.find({}).sort({ createdAt: -1 });
    const Count = await jobModel.countDocuments({});
    res.status(200).json({ message: "Jobs Fetched Successful", jobs, Count });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getJobById = async (req, res) => {
  const { id } = req.params;
  try {
    const job = await jobModel.findById(id);
    job.jobView++;
    job.save();
    res
      .status(200)
      .json({ message: "Job Fetched Successful", job, jobView: job.jobView });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const searchJobs = async (req, res) => {
  const { title } = req.params;
  console.log(title);
  try {
    const jobs = await jobModel.find({
      title: { $regex: title, $options: "i" },
    });
    res
      .status(200)
      .json({ message: "Searched Jobs Fetched Successfully", jobs });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const deleteJob = async (req, res) => {
  const { id } = req.params;
  try {
    const job = await jobModel.findByIdAndDelete(id);
    res.status(200).json({ message: "Job Deleted Successfully", job });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const updateJob = async (req, res) => {
  const { id } = req.params;

  try {
    const job = await jobModel.findByIdAndUpdate(
      id,
      {
        ...req.body,
      },
      { new: true }
    );
    res.status(200).json({ message: "Job Updated Successfully", job });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

module.exports = {
  createJob,
  getJobs,
  getJobById,
  deleteJob,
  searchJobs,
  updateJob,
  getJobsAdmin,
};
