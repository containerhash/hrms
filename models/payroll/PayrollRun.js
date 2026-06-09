const mongoose = require('mongoose');

const payrollRunSchema = new mongoose.Schema({
    month: { type: String, required: true }, // e.g., "March 2026"
    status: { type: String, enum: ['Draft', 'Finalized'], default: 'Draft' },
    processedBy: { type: String },
    records: [{
        employeeId: { type: String, required: true },
        // The final encrypted result blob
        encryptedResult: { type: String, required: true },
        resultIV: { type: String, required: true },
        resultAuthTag: { type: String, required: true },
        // The DEK used for THIS specific run (encrypted with MASTER_KEY)
        encryptedDEK: { type: String, required: true },
        dekIV: { type: String, required: true },
        dekAuthTag: { type: String, required: true }
    }],
    totalEmployeesProcessed: { type: Number, default: 0 },
    createdAt: { type: Date, default: Date.now },
    updatedAt: { type: Date, default: Date.now }
}, { collection: 'payrollRuns' });

module.exports = mongoose.model('PayrollRun', payrollRunSchema);
