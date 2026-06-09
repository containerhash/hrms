const crypto = require("crypto");
const PerkModel = require("../../model/Perks/Perks");
const { uploadFile } = require("../../Utils/s3");
const { convertToObjectId } = require("../../Utils");
const Logger = require("./../../../logger")("perksController.js");

const createPerk = async (req, res) => {
  const { category, text } = req.body;
  const file = req.file;
  const extArray = file.mimetype.split("/");
  const ext = extArray[extArray.length - 1];
  const filename = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
  const imageUrl = await uploadFile(file, filename);
  try {
    const perkExists = await PerkModel.findOne({
      category: new RegExp(`^${category}$`, "i"),
    });
    if (perkExists) {
      perkExists.items.push({ text, image: imageUrl });
      await perkExists.save();
      return res
        .status(201)
        .json({ message: "Perk Item Created", data: perkExists });
    }
    const newPerks = new PerkModel({
      category,
      items: [{ text, image: imageUrl }],
    });
    await newPerks.save();
    res.status(201).json({ message: "Perk Item Created", data: newPerks });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).send(e);
  }
};

const createPerkV1 = async (req, res) => {
  const { category, text, image } = req.body;
  try {
    const perkExists = await PerkModel.findOne({
      category: new RegExp(`^${category}$`, "i"),
    });
    if (perkExists) {
      perkExists.items.push({ text, image });
      await perkExists.save();
      return res
        .status(201)
        .json({ message: "Perk Item Created", data: perkExists });
    }
    const newPerks = new PerkModel({ category, items: [{ text, image }] });
    await newPerks.save();
    res.status(201).json({ message: "Perk Item Created", data: newPerks });
  } catch (e) {
    Logger.printError(e, req);

    res.status(400).send(e);
  }
};

const getPerks = async (req, res) => {
  const query = {};
  const { category } = req.query;
  if (category) {
    query = { ...query, title: { $regex: category, $options: "i" } };
  }
  try {
    const allPerks = await PerkModel.find(query).sort({ createdAt: -1 });
    res.status(200).json({
      message: "Perks Fetched Successful",
      data: { perks: allPerks, count: allPerks.length },
    });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getPerk = async (req, res) => {
  const { id } = req.params;
  try {
    const perk = await PerkModel.findById(id);
    res.status(200).json({ message: "Perk Fetched Successful", data: perk });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const getPerkItem = async (req, res) => {
  const { id, itemId } = req.params;
  try {
    const perks = await PerkModel.aggregate([
      { $match: { _id: convertToObjectId(id) } },
      { $unwind: "$items" },
      { $match: { "items._id": convertToObjectId(itemId) } },
      {
        $project: {
          _id: 0,
          category: 1,
          item: "$items",
        },
      },
    ]);

    if (perks.length < 1) {
      return res.status(404).json({ error: "Perks or Item not found." });
    }

    // The matching item is now available directly in getPerk.items[0]
    res.status(200).json({ message: "Perk Item Found", data: perks[0] });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const deletePerk = async (req, res) => {
  const { id } = req.params;
  try {
    await PerkModel.findByIdAndDelete(id);
    res.status(200).json({ message: "Perk Deleted Successfully" });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const deletePerkItem = async (req, res) => {
  const { id, itemId } = req.params;
  try {
    const perk = await PerkModel.findByIdAndUpdate(
      id,
      { $pull: { items: { _id: itemId } } },
      { new: true }
    );
    if (!perk) {
      return res.status(404).json({ error: "Perks or Item not found." });
    }
    if (perk.items.length < 1) {
      return deletePerk(req, res);
    }
    res.status(200).json({ message: "Perk Item Deleted Successfully" });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const updatePerkItem = async (req, res) => {
  let payload = {};

  const file = req.file;
  const { id, itemId } = req.params;

  try {
    /* update image  */
    if (req.file) {
      const extArray = file.mimetype.split("/");
      const ext = extArray[extArray.length - 1];
      const filename = `${crypto.randomBytes(16).toString("hex")}.${ext}`;
      const imageUrl = await uploadFile(file, filename);
      payload = { ...payload, "items.$.image": imageUrl };
    }
    payload = { ...payload, "items.$.text": req.body.text };

    const updatedPerks = await PerkModel.findOneAndUpdate(
      { _id: id, "items._id": itemId },
      {
        $set: payload,
      },
      { new: true }
    );
    if (!updatedPerks) {
      return res.status(404).json({ error: "Perks or Item not found." });
    }
    res
      .status(200)
      .json({ message: "Perk Updated Successfully", data: updatedPerks });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

const updatePerkItemV1 = async (req, res) => {
  let payload = {};
  const { id, itemId } = req.params;
  const { category, text, image } = req.body;
  if (category) {
    payload = { ...payload, category };
  }
  payload = { ...payload, "items.$.text": text, "items.$.image": image };
  try {
    const updatedPerks = await PerkModel.findOneAndUpdate(
      { _id: id, "items._id": itemId },
      {
        $set: payload,
      },
      { new: true }
    );
    if (!updatedPerks) {
      return res.status(404).json({ error: "Perks or Item not found." });
    }
    res
      .status(200)
      .json({ message: "Perk Updated Successfully", data: updatedPerks });
  } catch (e) {
    Logger.printError(e, req);
    res.status(400).json({ message: "Something Went Wrong", e });
  }
};

module.exports = {
  createPerk,
  createPerkV1,
  getPerks,
  getPerk,
  getPerkItem,
  deletePerk,
  deletePerkItem,
  updatePerkItem,
  updatePerkItemV1,
};
