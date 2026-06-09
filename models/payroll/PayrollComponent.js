const mongoose = require('mongoose');

const payrollComponentSchema = new mongoose.Schema({
    name: {
        type: String,
        required: true,
        trim: true
    },
    code: {
        type: String,
        required: true,
        trim: true
    },
    type: {
        type: String,
        enum: ['Earning', 'Deduction', 'Employer Contribution'],
        required: true
    },
    calculationType: {
        type: String,
        enum: ['Fixed Amount', '% of Basic', '% of Gross', 'Formula-Based'],
        required: true
    },
    amount: {
        type: Number,
        required: function () { return this.calculationType === 'Fixed Amount'; }
    },
    percentage: {
        type: Number,
        required: function () { return this.calculationType === '% of Basic' || this.calculationType === '% of Gross'; }
    },
    taxability: {
        type: String,
        enum: ['Fully Taxable', 'Partially', 'Exempt'],
        default: 'Fully Taxable'
    },
    ssfApplicable: {
        type: Boolean,
        default: true
    },
    citApplicable: {
        type: Boolean,
        default: true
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
}, { collection: 'payrollComponents' });

payrollComponentSchema.pre('save', function (next) {
    this.updatedAt = Date.now();
    next();
});

module.exports = mongoose.model('PayrollComponent', payrollComponentSchema);
