const mongoose = require("mongoose");

const ResumeFile = new mongoose.Schema({
  filename: String,
  contentType: String,
  data: Buffer,
  createdAt: { type: Date, default: Date.now },
});

const ResumeModel = mongoose.model("ResumeFile", ResumeFile);
module.exports = ResumeModel;
