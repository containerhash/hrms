const mongoose = require("mongoose");

const ItemSchema = new mongoose.Schema({
  image: {
    type: String,
    required: true,
  },
  text: {
    type: String,
    required: true,
  },
});

const PerksSchema = new mongoose.Schema({
  category: {
    type: String,
    required: true,
  },
  items: [ItemSchema],
});

const Perks = mongoose.model("perk", PerksSchema);

module.exports = Perks;
