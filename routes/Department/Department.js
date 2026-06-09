const express = require("express");
const router = express.Router();

const {
  createDepartment,
  getAllDepartment,
  updateDepartment,
  deleteDepartment,
  getdepartmentById,
} = require("../../controller/Department/DepartmentController");

router.post("/", createDepartment);
router.get("/", getAllDepartment);
router.get("/:id", getdepartmentById);
router.put("/:id", updateDepartment);
router.delete("/:id", deleteDepartment);
module.exports = router;
