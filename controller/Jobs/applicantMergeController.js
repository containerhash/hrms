const applicantModel = require("../../model/Jobs/Applicant");
const jobModel = require("../../model/Jobs/Job");
const Interview = require("../../model/Interview/Interview");
const feedbackModel = require("../../model/Interview/Feedback");
const { Onboarding } = require("../../model/Jobs/Onboarding");
const { ApplicationHistory, historyAction } = require("../../model/Jobs/ApplicationHistory");
const ResumeRankingModel = require("../../model/ResumeRanking/ResumeRanking");
const mongoose = require("mongoose");
const Logger = require("./../../../logger")("applicantMergeController.js");

/**
 * Merge two applicants into one.
 * The primaryId applicant survives, the secondaryId applicant is archived into primary's history and deleted.
 */
const mergeApplicants = async (req, res) => {
  const { primaryId, secondaryId } = req.body;

  if (!primaryId || !secondaryId) {
    return res.status(400).json({ success: false, message: "Both primaryId and secondaryId are required" });
  }

  if (primaryId === secondaryId) {
    return res.status(400).json({ success: false, message: "Cannot merge an applicant into itself" });
  }

  try {
    // 1. Fetch both applicants
    const primary = await applicantModel.findById(primaryId);
    const secondary = await applicantModel.findById(secondaryId);

    if (!primary || !secondary) {
      return res.status(404).json({ success: false, message: "One or both applicants not found" });
    }

    // Security check: must share email or phone
    if (primary.email !== secondary.email && primary.phone !== secondary.phone) {
      return res.status(400).json({ success: false, message: "Applicants do not appear to be the same person (different email and phone)" });
    }

    Logger.printInfo(`Merging applicant ${secondaryId} into ${primaryId}`);

    // 2. Fetch all data related to secondary for archiving
    const secondaryInterviews = await Interview.find({ applicantId: secondaryId });
    const secondaryFeedback = await feedbackModel.find({ scheduleId: { $in: secondaryInterviews.map(i => i._id) } });
    const secondaryOnboarding = await Onboarding.findOne({ applicantId: secondaryId });

    // Get job title for secondary's job
    const secondaryJob = await jobModel.findById(secondary.jobId);
    const secondaryJobTitle = secondaryJob ? secondaryJob.title : (secondary.position || "Unknown Position");

    // 3. Construct the archive entry
    const archiveEntry = {
      jobId: secondary.jobId,
      jobTitle: secondaryJobTitle,
      position: secondary.position,
      status: secondary.status,
      resume: secondary.resume,
      coverletter: secondary.coverletter,
      remarks: secondary.remarks,
      duration: secondary.duration,
      appliedDate: secondary.createdAt,
      resolvedDate: secondary.updatedAt,
      sessionNumber: secondary.sessionNumber,
      mergedAt: new Date(),
      mergedFrom: secondaryId.toString(),
      interviews: secondaryInterviews.map(iv => {
        const feedback = secondaryFeedback.find(f => f.scheduleId.toString() === iv._id.toString());
        return {
          interviewId: iv.interviewId,
          interviewType: iv.interviewType,
          round: iv.round,
          scheduledDate: iv.scheduledDate,
          status: iv.status,
          feedback: feedback || null,
          _id: iv._id
        };
      }),
      onboarding: secondaryOnboarding || null
    };

    // 4. Update primary with the archived record
    primary.previousApplications.push(archiveEntry);

    // Also update primary's personal info if secondary is newer and has data
    if (secondary.createdAt > primary.createdAt) {
      if (secondary.address) primary.address = secondary.address;
      if (secondary.city) primary.city = secondary.city;
      if (secondary.linkedIn) primary.linkedIn = secondary.linkedIn;
    }

    await primary.save();

    // 5. Re-point related records to the primaryId

    // Re-point Interviews
    await Interview.updateMany(
      { applicantId: secondaryId },
      { $set: { applicantId: primaryId, isArchived: true } }
    );

    // Re-point ApplicationHistory and mark as archived
    await ApplicationHistory.updateMany(
      { applicantId: secondaryId },
      { $set: { applicantId: primaryId, isArchived: true } }
    );

    // Re-point Onboarding
    await Onboarding.updateMany(
      { applicantId: secondaryId },
      { $set: { applicantId: primaryId, isArchived: true } }
    );

    // Re-point Resume Rankings
    await ResumeRankingModel.updateMany(
      { applicantID: secondaryId.toString() },
      { $set: { applicantID: primaryId.toString() } }
    );

    // 6. Record the merge action in history
    const history = new ApplicationHistory({
      applicantId: primaryId,
      action: historyAction.APPLICANT_MERGED,
      notes: `Merged record ${secondaryId} (${secondaryJobTitle}) into this profile.`,
      changedBy: req.user?._id || null,
      changes: {
        mergedRecord: secondaryId,
        mergedJob: secondaryJobTitle
      }
    });
    await history.save();

    // 7. Delete the secondary record (last step — safest)
    await applicantModel.findByIdAndDelete(secondaryId);

    res.status(200).json({
      success: true,
      message: "Applicants merged successfully",
      data: primary
    });

  } catch (error) {
    Logger.printError("Merge failed: " + error.message);
    res.status(500).json({ success: false, message: error.message });
  }
};

module.exports = {
  mergeApplicants
};
