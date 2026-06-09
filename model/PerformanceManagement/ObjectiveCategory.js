const mongoose = require("mongoose");
const Schema = mongoose.Schema;

const CategorySchema = new Schema({
  name: {
    type: String,
    required: true,
    unique: true,
    trim: true,
  },
  description: {
    type: String,
    required: false,
    trim: true,
  },
}, {
  timestamps: true,
  collection: 'objective_categories'
});

const ObjectiveCategory = mongoose.model("ObjectiveCategory", CategorySchema);
module.exports = { ObjectiveCategory };
