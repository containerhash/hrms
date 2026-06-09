const { CompetencieCategory } = require("../../model/competencies");
const Logger = require("./../../../logger")("competenciesCategory.js");

const createCompetenciesCategory = async (req, res) => {
  try {
    const data = await CompetencieCategory.create(req.body);
    res.status(200).json({ data, message: "Competencies Category Created" });
  } catch (error) {
    Logger.printError(error, req);
    res.status(404).json({ error });
  }
};
const getCompetenciesCategory = async (req, res) => {
  try {
    const data = await CompetencieCategory.find({});
    res.status(200).json({ data, success: true });
  } catch (error) {
    Logger.printError(error, req);
    res.status(404).json({ error });
  }
};
const updateCompetenciesCategory = async (req, res) => {
  const id = req.params.id;

  try {
    const data = await CompetencieCategory.findByIdAndUpdate(id, req.body, {
      new: true,
    });
    res.status(200).json({ data });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};

const deleteCompetenciesCategory = async (req, res) => {
  const id = req.params.id;
  try {
    const data = await CompetencieCategory.findByIdAndDelete(id);
    res.status(200).json({ data });
  } catch (error) {
    Logger.printError(error, req);
    res.status(500).json({ error });
  }
};
module.exports = {
  createCompetenciesCategory,
  getCompetenciesCategory,
  updateCompetenciesCategory,
  deleteCompetenciesCategory,
};
