const { Employee } = require("../model/Employee/Employee");

async function findEmployee(userSn) {
  try {
    return await Employee.findOne(
      { employeeNumber: userSn, status: "working" },
      { _id: 1 }
    );
  } catch (error) {
    throw error;
  }
}

/**
 * Generates the next employee number by finding the highest existing number and incrementing it by 1
 * @returns {Promise<number>} The next employee number
 */
async function generateNextEmployeeNumber() {
  try {
    // Find the employee with the highest employeeNumber
    const lastEmployee = await Employee.findOne({})
      .sort({ employeeNumber: -1 })
      .select('employeeNumber')
      .lean();

    // If no employees exist yet, start from 1000 or any other starting number
    const lastNumber = lastEmployee ? parseInt(lastEmployee.employeeNumber, 10) : 999;
    return lastNumber + 1;
  } catch (error) {
    console.error('Error generating employee number:', error);
    throw new Error('Failed to generate employee number');
  }
}

module.exports = { 
  findEmployee,
  generateNextEmployeeNumber 
};
