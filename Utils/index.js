const mongoose = require("mongoose");
module.exports.OId = (id) => mongoose.Types.ObjectId(id); // Convert id to ObjectId
module.exports.isValidObjectId = (id) => mongoose.Types.ObjectId.isValid(id);

module.exports.joinObject = (paths) =>
  paths.reduce((acc, current) => ({ ...acc, ...current }), {});
const convertToObjectId = (id) => mongoose.Types.ObjectId(id); // Convert id to ObjectId

const joinObject = (paths) =>
  paths.reduce((acc, current) => ({ ...acc, ...current }), {});
module.exports = { convertToObjectId, joinObject };
