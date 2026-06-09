const { IsObject, IsDate, IsString } = require("class-validator");
class LeaveDTO {
  @IsObject
  employeeId;
  @IsObject
  leaveTypeId;
  @IsDate
  requestedDate;
  @IsObject
  requestedTo;
  @IsString
  reason;
  @IsDate
  startdate;
  @IsDate
  enddate;
  @IsString
  status;
  @IsObject
  leaveAppliedBy;
}
module.exports = LeaveDTO;
