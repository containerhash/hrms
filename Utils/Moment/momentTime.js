const moment = require("moment");
const formatMomentTime = (time) => {
  return moment(time, "HH:mm").format("HH:mm A");
};
module.exports = { formatMomentTime };
