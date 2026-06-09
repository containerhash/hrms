const fs = require("fs");
const util = require("util");

module.exports.unlinkFile = (filePath) => util.promisify(fs.unlink)(filePath);
