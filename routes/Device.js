const express = require("express");
const {
  addDevice,
  getDevice,
  updateDevice,
  deleteDevice,
  syncDevice,
} = require("../Utils/Zk/DeviceManger");

const router = express.Router();

router.route("/").get(getDevice).post(addDevice);

router.route("/:id").patch(updateDevice).delete(deleteDevice);
router.route("/sync/:id").patch(syncDevice);

module.exports = router;
