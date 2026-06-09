async function checkDuplicateFields(Model, filter) {
  return await Model.findOne(filter);
}
module.exports = { checkDuplicateFields };
