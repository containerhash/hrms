const WFHGroupRepository = require("../model/WFH/wfhgroup");
const logger = require("../../logger")("wfhScheduler");

/**
 * Moves employees from regular to partial group after their end date
 */
const processDateBasedAssignments = async () => {
  try {
    logger.printInfo("Starting WFH date-based assignment processing");

    // Find all WFH groups with date-based assignments that have expired
    const groups = await WFHGroupRepository.find({
      applicableTo: {
        $elemMatch: {
          assignmentType: "date_based",
          endDate: { $lte: new Date() },
        },
      },
    });

    if (!groups || groups.length === 0) {
      logger.printInfo("No expired date-based assignments found");
      return;
    }

    // Find the partial WFH group
    const partialGroup = await WFHGroupRepository.findOne({
      wfh_group_type: "partial",
    });

    if (!partialGroup) {
      logger.printError("Partial WFH group not found");
      return;
    }

    let processedCount = 0;

    // Process each group with expired assignments
    for (const group of groups) {
      // Find expired assignments in this group
      const expiredAssignments = group.applicableTo.filter(
        (item) =>
          item.assignmentType === "date_based" &&
          item.endDate &&
          item.endDate <= new Date()
      );

      if (expiredAssignments.length === 0) continue;

      // Move each expired assignment to the partial group
      for (const assignment of expiredAssignments) {
        // Skip if already in partial group
        const alreadyInPartial = await WFHGroupRepository.findOne({
          _id: partialGroup._id,
          "applicableTo.employeeId": assignment.employeeId,
        });

        if (alreadyInPartial) {
          // Just remove from current group if already in partial
          await WFHGroupRepository.updateOne(
            { _id: group._id },
            { $pull: { applicableTo: { employeeId: assignment.employeeId } } }
          );
          continue;
        }

        // Add to partial group
        await WFHGroupRepository.findByIdAndUpdate(partialGroup._id, {
          $addToSet: {
            applicableTo: {
              employeeId: assignment.employeeId,
              assignmentType: "regular", // Change to regular assignment in partial group
              wfhdayused: assignment.wfhdayused || [],
            },
          },
        });

        // Remove from current group
        await WFHGroupRepository.updateOne(
          { _id: group._id },
          { $pull: { applicableTo: { employeeId: assignment.employeeId } } }
        );

        processedCount++;
      }
    }

    logger.printInfo(
      `Successfully processed ${processedCount} expired date-based assignments`
    );
  } catch (error) {
    logger.printError("Error processing date-based assignments:", error);
  }
};

module.exports = {
  processDateBasedAssignments,
};
