const PIFForm = require("../../model/PIF/pifForm");
const Employee = require("../../model/Employee/Employee").Employee;

// Admin assigns PIF form to an employee
const assignPIF = async (req, res) => {
  try {
    const { employeeId } = req.body;
    const assignedBy = req.user.empId;

    if (!employeeId) {
      return res
        .status(400)
        .json({ success: false, message: "Employee ID is required." });
    }

    // Check if PIF already exists for this employee
    const existing = await PIFForm.findOne({ employeeId });
    if (existing) {
      return res
        .status(400)
        .json({ success: false, message: "PIF already assigned to this employee." });
    }

    const pif = await PIFForm.create({
      employeeId,
      assignedBy,
      status: "Assigned",
    });

    const populated = await PIFForm.findById(pif._id)
      .populate({ path: "employeeId", select: "employeeName firstName lastName email designation employeeNumber", populate: { path: "designation", select: "title" } })
      .populate({ path: "assignedBy", select: "employeeName firstName lastName" });

    res.status(201).json({
      success: true,
      message: "PIF form assigned successfully.",
      pif: populated,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Employee gets their own PIF
const getMyPIF = async (req, res) => {
  try {
    const employeeId = req.user.empId;

    const pif = await PIFForm.findOne({ employeeId })
      .populate({ path: "employeeId", select: "employeeName firstName lastName email designation employeeNumber", populate: { path: "designation", select: "title" } })
      .populate({ path: "assignedBy", select: "employeeName firstName lastName" });

    if (!pif) {
      return res
        .status(404)
        .json({ success: false, message: "No PIF form assigned to you." });
    }

    res.status(200).json({ success: true, pif });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Admin gets all PIFs
const getAllPIFs = async (req, res) => {
  try {
    const pifs = await PIFForm.find()
      .populate({ path: "employeeId", select: "employeeName firstName lastName email designation employeeNumber", populate: { path: "designation", select: "title" } })
      .populate({ path: "assignedBy", select: "employeeName firstName lastName" })
      .sort({ createdAt: -1 });

    res.status(200).json({ success: true, pifs });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Employee submits/saves draft of PIF form
const submitPIF = async (req, res) => {
  try {
    const { id } = req.params;
    const { status, ...formData } = req.body;

    const pif = await PIFForm.findById(id);
    if (!pif) {
      return res
        .status(404)
        .json({ success: false, message: "PIF form not found." });
    }

    // Verify ownership
    if (pif.employeeId.toString() !== req.user.empId) {
      return res
        .status(403)
        .json({ success: false, message: "You can only submit your own PIF form." });
    }

    const newStatus = status === "Draft" ? "Draft" : "Submitted";

    const updated = await PIFForm.findByIdAndUpdate(
      id,
      { ...formData, status: newStatus },
      { new: true }
    )
      .populate({ path: "employeeId", select: "employeeName firstName lastName email designation employeeNumber", populate: { path: "designation", select: "title" } })
      .populate({ path: "assignedBy", select: "employeeName firstName lastName" });

    const msg = newStatus === "Draft" ? "PIF form saved as draft." : "PIF form submitted successfully.";
    res.status(200).json({ success: true, message: msg, pif: updated });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Admin updates a PIF form
const updatePIF = async (req, res) => {
  try {
    const { id } = req.params;
    const updateData = req.body;

    const pif = await PIFForm.findById(id);
    if (!pif) {
      return res
        .status(404)
        .json({ success: false, message: "PIF form not found." });
    }

    const updated = await PIFForm.findByIdAndUpdate(id, updateData, {
      new: true,
    })
      .populate({ path: "employeeId", select: "employeeName firstName lastName email designation employeeNumber", populate: { path: "designation", select: "title" } })
      .populate({ path: "assignedBy", select: "employeeName firstName lastName" });

    res.status(200).json({
      success: true,
      message: "PIF form updated successfully.",
      pif: updated,
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

// Admin deletes a PIF form (also allows reassign by deleting then assigning again)
const deletePIF = async (req, res) => {
  try {
    const { id } = req.params;

    const pif = await PIFForm.findById(id);
    if (!pif) {
      return res
        .status(404)
        .json({ success: false, message: "PIF form not found." });
    }

    await PIFForm.findByIdAndDelete(id);
    res.status(200).json({ success: true, message: "PIF form deleted successfully." });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
};

module.exports = {
  assignPIF,
  getMyPIF,
  getAllPIFs,
  submitPIF,
  updatePIF,
  deletePIF,
};
