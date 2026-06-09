const InterviewType = require("../../model/Interview/InterviewType");

// Create a new interview type
const createInterviewType = async (req, res) => {
  try {
    const { name, displayName } = req.body;
    if (!name) return res.status(400).json({ error: "name is required" });
    const payload = {
      name: String(name).trim().toLowerCase(),
      displayName: displayName || name,
      createdBy: req.user?._id,
    };
    const existing = await InterviewType.findOne({ name: payload.name });
    if (existing) return res.status(409).json({ error: "Interview type already exists" });
    const type = await InterviewType.create(payload);
    res.status(201).json({ message: "Interview type created", type });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};

// List interview types (active only if query ?active=true)
const listInterviewTypes = async (req, res) => {
  try {
    const { active } = req.query;
    const filter = {};
    if (active === "true") filter.isActive = true;
    const types = await InterviewType.find(filter).sort({ displayName: 1 });
    res.json({ types });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};

// Update active/inactive
const setInterviewTypeActive = async (req, res) => {
  try {
    const { id } = req.params;
    const { isActive } = req.body;
    if (typeof isActive !== "boolean") {
      return res.status(400).json({ error: "isActive must be boolean" });
    }
    const updated = await InterviewType.findByIdAndUpdate(
      id,
      { isActive },
      { new: true }
    );
    if (!updated) return res.status(404).json({ error: "Interview type not found" });
    res.json({ message: "Interview type updated", type: updated });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};

// Delete
const deleteInterviewType = async (req, res) => {
  try {
    const { id } = req.params;
    const deleted = await InterviewType.findByIdAndDelete(id);
    if (!deleted) return res.status(404).json({ error: "Interview type not found" });
    res.json({ message: "Interview type deleted" });
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
};

module.exports = {
  createInterviewType,
  listInterviewTypes,
  setInterviewTypeActive,
  deleteInterviewType,
};
