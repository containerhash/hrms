const mongoose = require('mongoose');

const employeeSalarySchema = new mongoose.Schema({
    employeeId: {
        type: String,
        required: true,
        unique: true
    },
    baseSalary: {
        type: String, // Stored encrypted
        required: true
    },
    baseSalaryIV: String,       // Initialization vector for base salary
    baseSalaryAuthTag: String,  // Authentication tag for base salary

    // Complex encrypted blob holding the entire JSON array of assigned components
    encryptedComponents: String,
    componentsIV: String,
    componentsAuthTag: String,

    effectiveDate: {
        type: Date,
        default: Date.now
    },
    isActive: {
        type: Boolean,
        default: true
    },
    createdAt: {
        type: Date,
        default: Date.now
    },
    updatedAt: {
        type: Date,
        default: Date.now
    }
}, { collection: 'employeeSalaries' });

employeeSalarySchema.pre('save', function (next) {
    this.updatedAt = Date.now();
    next();
});

module.exports = mongoose.model('EmployeeSalary', employeeSalarySchema);
