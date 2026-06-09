const Employee = require("../../model/Employee/Employee");
const Logger = require("../../../logger")("EmploymentDetails");

// Add or update employment details
const updateEmploymentDetails = async (req, res) => {
  const { id } = req.params;
  const { 
    employmentCategory, 
    employmentType, 
    designation, 
    startDate, 
    endDate, 
    remarks 
  } = req.body;

  try {
    const employee = await Employee.findById(id);
    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    const newEmploymentDetail = {
      employmentCategory,
      employmentType,
      designation,
      startDate: new Date(startDate),
      endDate: endDate ? new Date(endDate) : null,
      remarks,
      createdBy: req.user._id,
      updatedAt: new Date(),
      isCurrent: true
    };

    // If there's a current employment, mark it as not current and set end date
    if (employee.currentEmployment) {
      employee.employmentHistory.push({
        ...employee.currentEmployment.toObject(),
        isCurrent: false,
        updatedAt: new Date()
      });
    }

    // Set new current employment
    employee.currentEmployment = newEmploymentDetail;
    employee.employmentHistory.push(newEmploymentDetail);
    
    // Update employee status based on employment type
    employee.status = employmentType === 'contract' ? 'contract' : 'working';
    
    await employee.save();

    // Log the employment update
    await Employee.logEvent(employee._id, {
      event: 'employment_updated',
      actionBy: req.user._id,
      actionByName: req.user.employeeName || 'System',
      note: `Employment details updated: ${remarks}`,
      changedFields: [
        { field: 'employmentType', newValue: employmentType },
        { field: 'employmentCategory', newValue: employmentCategory },
        { field: 'designation', newValue: designation }
      ]
    });

    res.status(200).json({
      success: true,
      message: 'Employment details updated successfully',
      employment: employee.currentEmployment
    });
  } catch (error) {
    Logger.printError('Error updating employment details:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to update employment details',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

// Get employment history
const getEmploymentHistory = async (req, res) => {
  const { id } = req.params;

  try {
    const employee = await Employee.findById(id)
      .populate('currentEmployment.designation', 'title')
      .populate('employmentHistory.designation', 'title');

    if (!employee) {
      return res.status(404).json({ success: false, message: 'Employee not found' });
    }

    // Format the response
    const employmentHistory = employee.employmentHistory.map(item => ({
      id: item._id,
      startDate: item.startDate,
      endDate: item.endDate,
      employmentCategory: item.employmentCategory,
      employmentType: item.employmentType,
      designation: item.designation,
      remarks: item.remarks,
      isCurrent: item.isCurrent,
      createdAt: item.createdAt,
      updatedAt: item.updatedAt
    }));

    // Sort by start date (newest first)
    employmentHistory.sort((a, b) => new Date(b.startDate) - new Date(a.startDate));

    res.status(200).json({
      success: true,
      currentEmployment: employee.currentEmployment,
      employmentHistory
    });
  } catch (error) {
    Logger.printError('Error fetching employment history:', error);
    res.status(500).json({
      success: false,
      message: 'Failed to fetch employment history',
      error: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
};

module.exports = {
  updateEmploymentDetails,
  getEmploymentHistory
};
