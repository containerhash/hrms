const applicantModel = require("../../model/Jobs/Applicant");
const jobModel = require("../../model/Jobs/Job");
const path = require("path");
const ResumeModel = require("../../model/Jobs/ResumeFile");
const ResumeRankingModel = require("../../model/ResumeRanking/ResumeRanking");
const ResumeRanker = require("./../AI/ResumeRanker");
const { ApplicationHistory, historyAction } = require("../../model/Jobs/ApplicationHistory");
const fs = require("fs");
const Logger = require("./../../../logger")("applicantController.js");

async function streamToBuffer(stream) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    stream.on("data", (chunk) => chunks.push(chunk));
    stream.on("error", reject);
    stream.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

const createApplicant = async (req, res) => {
  const { jobId, email, linkedIn, position, yearsOfExperience, ...rest } =
    req.body;

  try {
    if (!email || !jobId || !linkedIn) {
      throw new Error("Missing required fields: email, jobId, and linkedIn are required.");
    }

    if (!req.files || !req.files.resume || !req.files.resume[0]) {
      throw new Error("Resume file is required.");
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      throw new Error("Invalid email format.");
    }

    const linkedInRegex =
      /^(http(s)?:\/\/)?([\w]+\.)?linkedin\.com\/(pub|in|profile)/;
    if (!linkedInRegex.test(linkedIn)) {
      throw new Error("Invalid LinkedIn URL.");
    }

    // Validate years of experience (optional field for now for old )
    if (yearsOfExperience !== undefined && yearsOfExperience !== null && yearsOfExperience !== '') {
      if (isNaN(yearsOfExperience) || yearsOfExperience < 0) {
        throw new Error("Years of experience must be a valid number.");
      }
    }

    const allowedFileTypes = [
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ];
    const resumeFile = req.files.resume[0];
    const coverLetterFile = req.files.coverletter
      ? req.files.coverletter[0]
      : null;

    if (!allowedFileTypes.includes(resumeFile.mimetype)) {
      throw new Error(
        "Invalid file type for resume. Only PDF or DOC/DOCX are allowed."
      );
    }
    if (coverLetterFile) {
      if (!allowedFileTypes.includes(coverLetterFile.mimetype)) {
        throw new Error(
          "Invalid file type for cover letter. Only PDF or DOC/DOCX are allowed."
        );
      }
    }

    const job = await jobModel.findById(jobId);
    if (!job) {
      throw new Error("Job not found");
    }

    const existingByEmail = await applicantModel.findOne({ email });

    if (existingByEmail) {
      const alreadyAppliedToThisJob = await applicantModel.findOne({
        jobId,
        email,
        sessionNumber: job.sessionNumber,
      });

      if (alreadyAppliedToThisJob) {
        throw new Error(
          "You have already applied to this job in the current session"
        );
      }
    }

    const linkedInUrl = linkedIn.startsWith("http")
      ? linkedIn
      : `https://${linkedIn}`;

    const applicantData = {
      jobId,
      email,
      position,
      linkedIn: linkedInUrl,
      sessionNumber: job.sessionNumber,
      yearsOfExperience,
      ...rest,
    };

    // Remove coverletter from applicantData if it's not a valid file upload
    delete applicantData.coverletter;

    if (req.megaFiles && req.megaFiles.resume) {
      applicantData.resume = req.megaFiles.resume;
    } else {
      applicantData.resume = resumeFile.filename;
    }

    if (coverLetterFile) {
      if (req.megaFiles && req.megaFiles.coverletter) {
        applicantData.coverletter = req.megaFiles.coverletter;
      } else {
        applicantData.coverletter = coverLetterFile.filename;
      }
    }

    // 4. Save to Database (PRIMARY SUCCESS POINT)
    const applicant = new applicantModel(applicantData);
    const user = await applicant.save();

    // 5. Send Success Response Immediately (Files are safe now)
    res.status(200).json({
      success: true,
      message: "Application submitted successfully",
      data: user,
    });

    // 6. AI Ranking (Background Process - Non-blocking)
    try {
      const jobDescription = {
        jobTitle: job.title,
        jobOverview: job.jobDetail,
        requiredExperience: job.minExperience,
        jobDescription: job.descriptions,
        jobQualifications: job.qnrs,
      };

      let resumePath;
      let isPDF = true;

      if (req.files && req.files.resume && req.files.resume[0]) {
        resumePath = req.files.resume[0].path;
      } else if (req.megaFiles && req.megaFiles.resume) {
        const { MegaS3Storage } = require("../../../mega-s3-storage");
        const megaStorage = new MegaS3Storage();

        const tempDir = path.join(process.cwd(), "temp");
        if (!fs.existsSync(tempDir)) fs.mkdirSync(tempDir, { recursive: true });

        resumePath = path.join(tempDir, `temp_rank_${Date.now()}.pdf`);
        const fileData = await megaStorage.downloadFile(
          req.megaFiles.resume.key
        );
        const fileBuffer = await streamToBuffer(fileData.body);
        fs.writeFileSync(resumePath, fileBuffer);
      }

      if (resumePath) {
        const ranker = new ResumeRanker("gemini-2.0-flash-lite");
        const response = await ranker.rankResume(
          jobDescription,
          resumePath,
          isPDF
        );

        const rankResult = new ResumeRankingModel({
          ...response,
          applicantID: user._id,
          jobID: jobId,
        });

        rankResult["overallFitRating"] = Number(
          parseFloat(rankResult["overallFitRating"]).toFixed(2)
        );
        await rankResult.save();
        Logger.printInfo("AI resume ranking success");
      }
    } catch (aiError) {
      const errMsg = aiError.message || String(aiError);
      if (
        errMsg.includes("quota") ||
        errMsg.includes("RESOURCE_EXHAUSTED") ||
        errMsg.includes("429")
      ) {
        Logger.printError(
          "AI service quota exceeded or rate limited: " +
            errMsg.substring(0, 100)
        );
      } else {
        Logger.printError(
          "AI resume ranking fail: " + errMsg.substring(0, 100)
        );
      }
    } finally {
      // Final Cleanup
      try {
        if (req.files) {
          if (
            req.files.resume?.[0]?.path &&
            fs.existsSync(req.files.resume[0].path)
          ) {
            fs.unlinkSync(req.files.resume[0].path);
          }
          if (
            req.files.coverletter?.[0]?.path &&
            fs.existsSync(req.files.coverletter[0].path)
          ) {
            fs.unlinkSync(req.files.coverletter[0].path);
          }
        }
        const tempDir = path.join(process.cwd(), "temp");
        if (fs.existsSync(tempDir)) {
          const tempFiles = fs
            .readdirSync(tempDir)
            .filter((f) => f.startsWith("temp_rank_"));
          tempFiles.forEach((f) => {
            const p = path.join(tempDir, f);
            if (fs.existsSync(p)) fs.unlinkSync(p);
          });
        }
      } catch (e) {}
    }
    return; // Stop here, response already sent
  } catch (error) {
    // ROLLBACK: Delete orphaned files from Mega and Local if validation/saving failed
    try {
      if (req.megaFiles) {
        const { MegaS3Storage } = require("../../../mega-s3-storage");
        const megaStorage = new MegaS3Storage();
        if (req.megaFiles.resume?.key)
          await megaStorage
            .deleteFile(req.megaFiles.resume.key)
            .catch(() => {});
        if (req.megaFiles.coverletter?.key)
          await megaStorage
            .deleteFile(req.megaFiles.coverletter.key)
            .catch(() => {});
      }

      if (req.files) {
        Object.values(req.files)
          .flat()
          .forEach((file) => {
            if (file.path && fs.existsSync(file.path)) fs.unlinkSync(file.path);
          });
      }
    } catch (cleanupErr) {
      Logger.printError("Rollback cleanup failed: " + cleanupErr.message);
    }

    Logger.printError(error, req);
    res.status(400).json({ success: false, message: error.message });
  }
};

const getApplicant = async (req, res) => {
  try {
    const { page = 1, limit = 10, filterType, filterValue } = req.query;
    let query = {};

    const currentPage = Math.max(parseInt(page, 10), 1);
    const countQuery = {};

    if (filterType === "fullName") {
      countQuery.fullName = { $regex: filterValue, $options: "i" };
    } else if (filterType === "position") {
      countQuery.position = { $regex: filterValue, $options: "i" };
    }

    const count = await applicantModel.countDocuments(countQuery);
    const totalPages = Math.ceil(count / limit);
    const validatedPage = Math.min(currentPage, totalPages);

    // Check if filterValue exists in the database
    const exists = await applicantModel.exists({
      [filterType]: { $regex: filterValue, $options: "i" },
    });

    if (!exists) {
      return res.status(200).json({
        message: "Filter Value did not match",
        applicants: [],
        totalDocument: 0,
        currentPage: 1,
      });
    }

    if (filterType === "fullName") {
      query.fullName = { $regex: filterValue, $options: "i" };
    } else if (filterType === "position") {
      query.position = { $regex: filterValue, $options: "i" };
    }

    const applicants = await applicantModel.aggregate([
      {
        $match: query,
      },
      {
        $addFields: {
          jobObjectId: { $toObjectId: "$jobId" }
        }
      },
      {
        $lookup: {
          from: "jobmodels",
          localField: "jobObjectId",
          foreignField: "_id",
          as: "jobDetails"
        }
      },
      {
        $addFields: {
          jobTitle: {
            $ifNull: [
              { $arrayElemAt: ["$jobDetails.title", 0] },
              "$position"
            ]
          }
        }
      },
      {
        $lookup: {
          from: "rankings",
          let: { applicantId: { $toString: "$_id" } },
          pipeline: [
            {
              $match: {
                $expr: {
                  $eq: ["$applicantID", "$$applicantId"],
                },
              },
            },
            {
              $project: {
                _id: 0,
                score: "$overallFitRating",
              },
            },
          ],
          as: "ranking",
        },
      },
      {
        $addFields: {
          score: { $arrayElemAt: ["$ranking.score", 0] },
        },
      },
      {
        $lookup: {
          from: "applicantmodels",
          let: { email: "$email", phone: "$phone", currentId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $ne: ["$_id", "$$currentId"] },
                    {
                      $or: [
                        { $and: [{ $ne: ["$$email", null] }, { $ne: ["$$email", ""] }, { $eq: ["$email", "$$email"] }] },
                        { $and: [{ $ne: ["$$phone", null] }, { $ne: ["$$phone", 0] }, { $eq: ["$phone", "$$phone"] }] }
                      ]
                    }
                  ]
                }
              }
            },
            {
              $addFields: {
                jobObjId: { $toObjectId: "$jobId" }
              }
            },
            {
              $lookup: {
                from: "jobmodels",
                localField: "jobObjId",
                foreignField: "_id",
                as: "jobInfo"
              }
            },
            {
              $project: {
                _id: 1,
                status: 1,
                jobTitle: {
                  $ifNull: [
                    { $arrayElemAt: ["$jobInfo.title", 0] },
                    "$position"
                  ]
                }
              }
            }
          ],
          as: "relatedApplicants"
        }
      },
      {
        $addFields: {
          relatedApplicantsCount: { $size: "$relatedApplicants" },
          hasPreviousRejection: {
            $gt: [
              {
                $size: {
                  $filter: {
                    input: "$relatedApplicants",
                    as: "ra",
                    cond: { 
                      $or: [
                        { $eq: ["$$ra.status", "rejected"] },
                        { $eq: ["$$ra.status", "not_a_fit"] },
                        { $eq: ["$$ra.status", "did_not_join"] }
                      ]
                    }
                  }
                }
              },
              0
            ]
          }
        }
      },
      {
        $sort: { createdAt: -1 },
      },
      {
        $skip: (validatedPage - 1) * limit,
      },
      {
        $limit: parseInt(limit, 10),
      },
    ]);
    const startSerialNumber = (validatedPage - 1) * limit + 1;

    // Add serial numbers to each applicant object, starting from the calculated serial number
    const applicantsWithSerial = applicants.map((applicant, index) => ({
      ...applicant,
      sn: startSerialNumber + index,
      score: applicant.score || null,
    }));
    res.status(200).json({
      message: "Applicants Fetched Successfully",
      applicants: applicantsWithSerial,
      totalDocument: count,
      currentPage: validatedPage,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ message: "Error retrieving applicants" });
  }
};

const getResume = async (req, res) => {
  const file = await ResumeModel.findById(req.params.id);
  if (!file) {
    return res.status(404).send("File not found");
  }
  res.set("Content-Type", file.contentType);
  res.send(file.data);
};

const updateApplicantStatus = async (req, res) => {
  const { id } = req.params;
  const { status, remarks } = req.body;

  try {
    // Fetch applicant to get createdAt
    const applicant = await applicantModel.findById(id);
    if (!applicant) {
      return res
        .status(404)
        .json({ success: false, message: "Applicant not found" });
    }
    // Calculate duration from applied date (createdAt) to now
    const appliedDate = applicant.createdAt;
    const now = new Date();
    // Duration in days, hours, minutes
    const ms = now - appliedDate;
    const days = Math.floor(ms / (1000 * 60 * 60 * 24));
    const hours = Math.floor((ms % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
    let duration = "";
    if (days > 0) duration += `${days}d `;
    if (hours > 0) duration += `${hours}h `;
    duration += `${minutes}m`;

    // Update applicant with new fields
    const updatedApplicant = await applicantModel.findByIdAndUpdate(
      id,
      { status, remarks, duration },
      { new: true }
    );

    res.status(201).json({
      success: "true",
      message: `Status Changed to ${status}`,
      applicant: updatedApplicant,
    });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ success: false, message: error.message });
  }
};

const getApplicantById = async (req, res) => {
  const { id } = req.params;
  try {
    const applicant = await applicantModel.findById(id);
    const jobModel = require("../../model/Jobs/Job");
    const Interview = require("../../model/Interview/Interview");
    const feedbackModel = require("../../model/Interview/Feedback");
    
    let applicantObj = applicant?.toObject();
    
    if (applicantObj?.jobId) {
      const job = await jobModel.findById(applicantObj.jobId).lean();
      applicantObj.jobId = job 
        ? { _id: job._id, title: job.title } 
        : { _id: applicantObj.jobId, title: applicantObj.position || "Unknown Position" };
    }
    
    let relatedApplicants = [];
    if (applicant && applicant.email) {
      const related = await applicantModel.find({ 
        $or: [{ email: applicant.email }, { phone: applicant.phone }],
        _id: { $ne: applicant._id }
      }).lean();
      
      relatedApplicants = await Promise.all(
        related.map(async (r) => {
          if (r.jobId) {
            const job = await jobModel.findById(r.jobId).lean();
            r.jobId = job 
              ? { _id: job._id, title: job.title } 
              : { _id: r.jobId, title: r.position || "Unknown Position" };
          }
          
          const interviews = await Interview.find({ applicantId: r._id })
            .populate("interviewerId", "employeeName")
            .lean();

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
          
          return { ...r, interviews: interviewsWithFeedback };
        })
      );
    }
    
    res
      .status(200)
      .json({ 
        message: "Applicant Fetched Successfully", 
        applicant: applicantObj,
        relatedApplicants
      });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const searchApplicant = async (req, res) => {
  const { firstName } = req.params;
  try {
    const applicant = await applicantModel.find({
      firstName: { $regex: firstName, $options: "i" },
    });
    res
      .status(200)
      .json({ message: "Applicant Fetched Successfully", applicant });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const deleteApplicant = async (req, res) => {
  const { id } = req.params;
  try {
    const applicant = await applicantModel.findByIdAndDelete(id);
    const filePath = path.join(
      __dirname,
      `../../public/resume/${applicant.resume}`
    );
    fs.unlink(filePath, (err) => {
      if (err) throw err;
    });
    res
      .status(200)
      .json({ message: "Applicant Deleted Successfully", applicant });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getApplicationByJob = async (req, res) => {
  const { id } = req.query;
  try {
    let query = [
      {
        $addFields: {
          jobObjectId: { $toObjectId: "$jobId" },
        },
      },
      {
        $lookup: {
          from: "jobmodels",
          localField: "jobObjectId",
          foreignField: "_id",
          as: "jobDetails",
        },
      },
      {
        $unwind: "$jobDetails",
      },
      {
        $lookup: {
          from: "rankings",
          let: {
            jobId: "$jobId",
            applicantId: "$_id",
          },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $eq: ["$jobID", "$$jobId"] },
                    { $eq: ["$applicantID", { $toString: "$$applicantId" }] },
                  ],
                },
              },
            },
            {
              $project: {
                _id: 0,
                score: "$overallFitRating",
              },
            },
          ],
          as: "ranking",
        },
      },
      {
        $addFields: {
          ranking: { $arrayElemAt: ["$ranking.score", 0] },
        },
      },
      // Lookup related applicants (same email/phone, different record) for duplicate detection
      {
        $lookup: {
          from: "applicantmodels",
          let: { email: "$email", phone: "$phone", currentId: "$_id" },
          pipeline: [
            {
              $match: {
                $expr: {
                  $and: [
                    { $ne: ["$_id", "$$currentId"] },
                    {
                      $or: [
                        { $and: [{ $ne: ["$$email", null] }, { $ne: ["$$email", ""] }, { $eq: ["$email", "$$email"] }] },
                        { $and: [{ $ne: ["$$phone", null] }, { $ne: ["$$phone", 0] }, { $eq: ["$phone", "$$phone"] }] }
                      ]
                    }
                  ]
                }
              }
            },
            {
              $addFields: {
                jobObjId: { $toObjectId: "$jobId" }
              }
            },
            {
              $lookup: {
                from: "jobmodels",
                localField: "jobObjId",
                foreignField: "_id",
                as: "jobInfo"
              }
            },
            {
              $project: {
                _id: 1,
                status: 1,
                jobTitle: {
                  $ifNull: [
                    { $arrayElemAt: ["$jobInfo.title", 0] },
                    "$position"
                  ]
                }
              }
            }
          ],
          as: "_relatedApplicants"
        }
      },
      {
        $addFields: {
          _relatedApplicantsCount: { $size: "$_relatedApplicants" },
          _hasPreviousRejection: {
            $gt: [
              {
                $size: {
                  $filter: {
                    input: "$_relatedApplicants",
                    as: "ra",
                    cond: { 
                      $or: [
                        { $eq: ["$$ra.status", "rejected"] },
                        { $eq: ["$$ra.status", "not_a_fit"] },
                        { $eq: ["$$ra.status", "did_not_join"] }
                      ]
                    }
                  }
                }
              },
              0
            ]
          }
        }
      },
      {
        $group: {
          _id: "$jobId",
          jobTitle: { $first: "$jobDetails.title" },
          status: { $first: "$jobDetails.status" },
          applicationNumber: { $sum: 1 },
          applications: {
            $push: {
              _id: "$_id",
              email: "$email",
              phone: "$phone",
              address: "$address",
              city: "$city",
              state: "$state",
              postal: "$postal",
              resume: "$resume",
              status: "$status",
              fullName: "$fullName",
              linkedIn: "$linkedIn",
              createdAt: "$createdAt",
              updatedAt: "$updatedAt",
              position: "$jobDetails.title",
              isAdded: "$isAdded",
              score: "$ranking",
              relatedApplicantsCount: "$_relatedApplicantsCount",
              hasPreviousRejection: "$_hasPreviousRejection",
              relatedApplicants: "$_relatedApplicants",
            },
          },
        },
      },
      // Unwind applications to sort them
      {
        $unwind: "$applications",
      },
      // Sort applications by createdAt in descending order
      {
        $sort: { "applications.createdAt": -1 },
      },
      // Group again to reassemble the applications array
      {
        $group: {
          _id: "$_id", // Group by jobId again
          jobTitle: { $first: "$jobTitle" },
          status: { $first: "$status" },
          applicationNumber: { $first: "$applicationNumber" }, // Keep the count
          applications: { $push: "$applications" }, // Rebuild the applications array
        },
      },
      // Final sort if needed
      {
        $sort: {
          createdAt: -1,
          jobTitle: 1, // Sort by createdAt if necessary at the top level
        },
      },
    ];

    // Match stage based on id if provided
    if (id && id !== "undefined") {
      query.splice(3, 0, {
        $match: {
          jobId: id,
        },
      });
    }

    const applicationsWIthJob = await applicantModel.aggregate(query);
    const applications = applicationsWIthJob.map((app, index) => ({
      ...app,
      key: index + 1,
      applications: app.applications.map((application, index) => ({
        ...application,
        key: index + 1,
      })),
    }));
    const count = applications.length;
    res.status(200).json({
      message: "Applications Fetched Successfully",
      applications,
      count,
    });
  } catch (e) {
    console.log(e);
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

module.exports = {
  createApplicant,
  getApplicant,
  getApplicantById,
  searchApplicant,
  deleteApplicant,
  updateApplicantStatus,
  getResume,
  getApplicationByJob,
};
//test
