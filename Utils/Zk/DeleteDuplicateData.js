const Logger = require("./../../../logger")("DeleteDuplicateData.js");
const deleteDuplicateData = (device) => {
  device
    .aggregate([
      {
        $group: {
          _id: {
            userSn: "$userSn",
            deviceUserId: "$deviceUserId",
            verifyType: "$verifyType",
            recordTime: "$recordTime",
            verifyState: "$verifyState",
            ip: "$ip",
          },
          ids: { $addToSet: "$_id" },
          count: { $sum: 1 },
        },
      },
      {
        $match: {
          count: { $gt: 1 },
        },
      },
      {
        $project: {
          ids: { $slice: ["$ids", 1, { $subtract: [{ $size: "$ids" }, 1] }] },
        },
      },
      {
        $unwind: "$ids",
      },
      {
        $group: {
          _id: null,
          ids: { $addToSet: "$ids" },
        },
      },
    ])
    .exec((err, result) => {
      if (err) {
        Logger.printInfo(`Error: ${err.message}`);
      } else {
        if (result.length > 0) {
          const ids = result[0].ids;
          device.deleteMany({ _id: { $in: ids } }).exec((err, result) => {
            if (err) {
              Logger.printInfo(`Error: ${err.message}`);
            } else {
              Logger.printInfo(`${result.deletedCount} duplicates deleted.`);
            }
          });
        } else {
          Logger.printInfo("No duplicates found.");
        }
      }
    });
};
module.exports = { deleteDuplicateData };
