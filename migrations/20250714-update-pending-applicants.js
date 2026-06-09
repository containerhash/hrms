const mongoose = require("mongoose");
const Applicant = require("../model/Jobs/Applicant");
const Interview = require("../model/Interview/Interview");

// Ashar 2082 started on 2025-04-13 (Gregorian date)
const ASHAR_2082_START_DATE = new Date("2025-04-13T00:00:00.000Z");

async function updatePendingApplicants() {
  try {
    console.log("Starting migration: Update applicant statuses");
    console.log("Ashar 2082 started on:", ASHAR_2082_START_DATE);

    // Get all pending applicants
    const allPending = await Applicant.find({ status: "pending" });
    console.log(`Found ${allPending.length} pending applicants in total`);

    let updatedCount = 0;
    let selectedCount = 0;
    let notFitCount = 0;

    // First, handle all pending applicants with interviews (regardless of date)
    for (const applicant of allPending) {
      const hasInterview = await Interview.findOne({
        $or: [
          { applicantId: applicant._id },
          {
            applicantEmail: { $regex: new RegExp(`^${applicant.email}$`, "i") },
          },
        ],
        status: { $ne: "Cancelled" },
      }).lean();

      if (hasInterview) {
        console.log(
          `Updating ${applicant.email} to 'selected' (has interview)`
        );
        await Applicant.updateOne(
          { _id: applicant._id },
          { $set: { status: "selected" } }
        );
        selectedCount++;
        updatedCount++;
      }
    }

    // Then handle pre-Ashar applicants without interviews
    const preAsharApplicants = allPending.filter(
      (applicant) => applicant.createdAt < ASHAR_2082_START_DATE
    );

    console.log(
      `Found ${preAsharApplicants.length} pending applicants before Ashar 2082`
    );

    for (const applicant of preAsharApplicants) {
      // Skip if we already processed this applicant in the first pass
      if (applicant.status !== "pending") continue;

      console.log(
        `Updating ${applicant.email} to 'not_a_fit' (no interview before Ashar 2082)`
      );
      await Applicant.updateOne(
        { _id: applicant._id },
        { $set: { status: "not_a_fit" } }
      );
      notFitCount++;
      updatedCount++;
    }

    // Log summary
    console.log("\nMigration Summary:");
    console.log(`- Total pending applicants processed: ${allPending.length}`);
    console.log(`- Updated to 'selected' (has interviews): ${selectedCount}`);
    console.log(
      `- Updated to 'not_a_fit' (pre-Ashar, no interviews): ${notFitCount}`
    );
    console.log(`- Total updates made: ${updatedCount}`);

    console.log(`Migration completed successfully`);
    console.log(`Updated ${updatedCount} total applicants`);
    console.log(
      `- Set ${selectedCount} applicants to 'selected' (has interviews)`
    );
    console.log(
      `- Set ${notFitCount} applicants to 'not_a_fit' (no interviews)`
    );

    return { updatedCount, selectedCount, notFitCount };
  } catch (error) {
    console.error("Migration failed:", error);
    throw error;
  }
}

// Run the migration if called directly
if (require.main === module) {
  require("dotenv").config();
  const { connectDB, disconnectDB } = require("../db");

  // Connect to database
  connectDB();

  // Run migration after a short delay to ensure connection is established
  setTimeout(async () => {
    try {
      await updatePendingApplicants();
      console.log("Migration completed successfully");
      disconnectDB();
      process.exit(0);
    } catch (error) {
      console.error("Migration failed:", error);
      disconnectDB();
      process.exit(1);
    }
  }, 1000);
}

module.exports = updatePendingApplicants;
