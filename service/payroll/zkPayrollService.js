const mongoose = require('mongoose');

// Models
const employeeSchema = new mongoose.Schema({
    employeeId: { type: String, required: true, unique: true },
    name: String,
    department: String,
    role: String,
    encryptedSalary: String,
    salaryIV: String,
    salaryAuthTag: String,
    createdAt: { type: Date, default: Date.now }
}, { collection: 'employees' });

const keyVaultSchema = new mongoose.Schema({
    employeeId: { type: String, required: true, unique: true },
    encryptedDEK: String,
    dekIV: String,
    dekAuthTag: String,
    createdAt: { type: Date, default: Date.now }
}, { collection: '__keyVault' });

const Employee = mongoose.models.Employee || mongoose.model('Employee', employeeSchema);
const KeyVault = mongoose.models.KeyVault || mongoose.model('KeyVault', keyVaultSchema);
const PayrollComponent = require('../../models/payroll/PayrollComponent');
const EmployeeSalary = require('../../models/payroll/EmployeeSalary');
const PayrollRun = require('../../models/payroll/PayrollRun');

class ZKPayrollService {
    /**
     * Helper to get Cloudflare Access headers for Service Token authentication
     */
    static getWorkerHeaders() {
        const headers = { 'Content-Type': 'application/json', 'Origin': process.env.HRMS_ORIGIN };

        // Add Service Token headers if present in .env
        if (process.env.CF_ACCESS_CLIENT_ID && process.env.CF_ACCESS_CLIENT_SECRET) {
            headers['CF-Access-Client-Id'] = process.env.CF_ACCESS_CLIENT_ID;
            headers['CF-Access-Client-Secret'] = process.env.CF_ACCESS_CLIENT_SECRET;
        }

        return headers;
    }

    /**
     * List employees who have encrypted payroll data
     */
    static async listEmployees() {
        const { Employee } = require('../../model/Employee/Employee');

        // We use aggregation to join Employee -> Department -> EmployeeSalary
        // We only return employees who have the active status (working only)
        const pipeline = [
            {
                $match: { status: 'working' } // Only show working employees
            },
            {
                $lookup: {
                    from: 'departments', // Collection name for Department
                    localField: 'department',
                    foreignField: '_id',
                    as: 'departmentData'
                }
            },
            {
                $lookup: {
                    from: 'employeesalaries', // Need exact collection name for EmployeeSalary 
                    localField: '_id',
                    foreignField: 'employeeId',
                    as: 'salaryData'
                }
            },
            {
                $project: {
                    employeeId: '$_id',
                    eid: '$employeeNumber',
                    employeeName: '$employeeName',
                    department: { $arrayElemAt: ['$departmentData.name', 0] },
                    // Has Salary Assigned? (True if salaryData array has items)
                    hasSalaryAssigned: { $gt: [{ $size: '$salaryData' }, 0] },
                    // We can return the encrypted hash here to indicate status if we wanted to
                    // but for the list view, just knowing if they have an active record is enough
                    effectiveFrom: { $arrayElemAt: ['$salaryData.effectiveDate', 0] }
                }
            }
        ];

        return await Employee.aggregate(pipeline);
    }

    /**
     * Call Worker to DECRYPT
     */
    static async getDecryptedPayroll(employeeId) {
        const salary = await EmployeeSalary.findOne({ employeeId });
        const keyVault = await KeyVault.findOne({ employeeId });

        if (!salary || !keyVault) throw new Error('Salary data not found for this employee');

        const response = await fetch(process.env.WORKER_URL, {
            method: 'POST',
            headers: this.getWorkerHeaders(),
            body: JSON.stringify({
                employeeId,
                encryptedSalary: salary.baseSalary,
                salaryIV: salary.baseSalaryIV,
                salaryAuthTag: salary.baseSalaryAuthTag,
                encryptedDEK: keyVault.encryptedDEK,
                dekIV: keyVault.dekIV,
                dekAuthTag: keyVault.dekAuthTag
            })
        });

        const workerResult = await response.json();
        if (!workerResult.success) {
            throw new Error(`Worker decryption failed: ${workerResult.error || 'Unknown error'}`);
        }
        return workerResult;
    }

    /**
     * Call Worker to ENCRYPT (No MASTER_KEY needed here!)
     */
    static async createEncryptedEmployee(data) {
        const encryptUrl = `${process.env.WORKER_URL.replace(/\/$/, '')}/encrypt`;

        const response = await fetch(encryptUrl, {
            method: 'POST',
            headers: this.getWorkerHeaders(),
            body: JSON.stringify({ employeeSalaryData: data.salary })
        });

        const blobs = await response.json();
        if (!blobs.success) throw new Error('Encryption failed at worker');

        await KeyVault.create({
            employeeId: data.employeeId,
            encryptedDEK: blobs.encryptedDEK,
            dekIV: blobs.dekIV,
            dekAuthTag: blobs.dekAuthTag
        });

        await Employee.create({
            employeeId: data.employeeId,
            name: data.name,
            department: data.department,
            role: data.role,
            encryptedSalary: blobs.encryptedSalary,
            salaryIV: blobs.salaryIV,
            salaryAuthTag: blobs.salaryAuthTag
        });

        return { success: true };
    }

    // ==========================================
    // Payroll Components Management
    // ==========================================

    /**
     * Get all active payroll components
     */
    static async getComponents() {
        return await PayrollComponent.find({ isActive: true }).sort({ type: 1, name: 1 });
    }

    /**
     * Create a new payroll component
     */
    static async createComponent(data) {
        const component = new PayrollComponent({
            name: data.componentName,
            code: data.componentCode,
            type: data.componentType,
            calculationType: data.calculationType,
            amount: data.fixedAmount || 0,
            percentage: data.percentage || 0,
            taxability: data.taxability,
            ssfApplicable: data.ssfApplicable,
            citApplicable: data.citApplicable
        });
        return await component.save();
    }

    /**
     * Update an existing payroll component
     */
    static async updateComponent(id, data) {
        return await PayrollComponent.findByIdAndUpdate(
            id,
            { $set: data },
            { new: true, runValidators: true }
        );
    }

    /**
     * Soft delete a payroll component
     */
    static async deleteComponent(id) {
        return await PayrollComponent.findByIdAndUpdate(
            id,
            { $set: { isActive: false } },
            { new: true }
        );
    }

    // ==========================================
    // Employee Salary Assignments Management
    // ==========================================

    /**
     * Assign or update an employee's salary structure.
     * This calls the CF Worker to ENCRYPT the data before saving.
     * @param {Object} employeeData - Contains employeeId, baseSalary, components array
     */
    static async assignSalary(employeeData) {
        // 1. Send the complex nested object to the Worker for encryption
        const encryptUrl = `${process.env.WORKER_URL.replace(/\/$/, '')}/encrypt`;

        const response = await fetch(encryptUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Origin': process.env.HRMS_ORIGIN },
            // worker now expects `employeeSalaryData` object
            body: JSON.stringify({ employeeSalaryData: employeeData })
        });

        const blobs = await response.json();
        if (!blobs.success) throw new Error(`Encryption failed at worker: ${blobs.error || 'Unknown error'}`);

        // 2. The Worker returns BOTH the encrypted DEK and the encrypted payload data
        // We save the encrypted payload into EmployeeSalary, and the encrypted DEK into KeyVault.

        // Upsert KeyVault
        await KeyVault.findOneAndUpdate(
            { employeeId: employeeData.employeeId },
            {
                encryptedDEK: blobs.encryptedDEK,
                dekIV: blobs.dekIV,
                dekAuthTag: blobs.dekAuthTag
            },
            { upsert: true, new: true }
        );

        // Upsert EmployeeSalary (the actual assigned structured components)
        // Notice we are NOT saving the plaintext baseSalary or component amounts here.
        const employeeSalary = await EmployeeSalary.findOneAndUpdate(
            { employeeId: employeeData.employeeId },
            {
                // We use the same fields returned from the worker that represent the single JSON block
                baseSalary: blobs.encryptedSalary,
                baseSalaryIV: blobs.salaryIV,
                baseSalaryAuthTag: blobs.salaryAuthTag,
                effectiveDate: employeeData.effectiveDate
            },
            { upsert: true, new: true }
        );

        return employeeSalary;
    }

    // ==========================================
    // Monthly Payroll Run Logic
    // ==========================================

    /**
     * Process monthly payroll for all active employees.
     * This iterates through employees, decrypts via Worker, and stores results.
     */
    static async processMonthlyPayroll(month, processedBy) {
        const salaries = await EmployeeSalary.find({ isActive: true });
        const results = [];

        for (const salary of salaries) {
            try {
                // Get decrypted/calculated results from worker
                const payroll = await this.getDecryptedPayroll(salary.employeeId);

                // For a real production app, we would ENCRYPT this result before storing it in PayrollRun.
                // For now, we'll store the results as is (or use the worker to encrypt it if available).
                // I'll stick to the plan: store encrypted.

                const encryptUrl = `${process.env.WORKER_URL.replace(/\/$/, '')}/encrypt`;
                const encResponse = await fetch(encryptUrl, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'Origin': process.env.HRMS_ORIGIN },
                    body: JSON.stringify({ employeeSalaryData: payroll.payroll })
                });

                const encData = await encResponse.json();

                results.push({
                    employeeId: salary.employeeId,
                    encryptedResult: encData.encryptedSalary,
                    resultIV: encData.salaryIV,
                    resultAuthTag: encData.salaryAuthTag,
                    // Store the DEK details for historical decryption
                    encryptedDEK: encData.encryptedDEK,
                    dekIV: encData.dekIV,
                    dekAuthTag: encData.dekAuthTag
                });
            } catch (err) {
                console.error(`Failed to process payroll for ${salary.employeeId}:`, err.message);
            }
        }

        const run = await PayrollRun.findOneAndUpdate(
            { month },
            {
                status: 'Finalized',
                processedBy,
                records: results,
                totalEmployeesProcessed: results.length
            },
            { upsert: true, new: true }
        );

        return run;
    }

    /**
     * Fetch a payroll run by month.
     */
    static async getPayrollRun(month) {
        const run = await PayrollRun.findOne({ month });
        if (!run) throw new Error('Payroll run not found for this month');
        return run;
    }

    /**
     * Dashboard Metrics Aggregation
     * Retrieves high-level counts without leaking individual encrypted blobs.
     */
    static async getDashboardMetrics() {
        const { Employee } = require('../../model/Employee/Employee');

        // Basic Stats
        const totalEmployees = await Employee.countDocuments({ status: 'working' });
        const assignedSalaries = await EmployeeSalary.countDocuments();
        const totalRuns = await PayrollRun.countDocuments({ status: 'Finalized' });

        // Get the historical run records to pass to the frontend for Worker decryption & chart building
        const runHistory = await PayrollRun.find({ status: 'Finalized' })
            .select('month records totalEmployeesProcessed createdAt')
            .sort({ createdAt: -1 })
            .limit(12);

        // NOTE: The actual Y-axis currency amounts for "Total Gross Payroll", "Net Pay", etc., 
        // are trapped inside AES-GCM encrypted blobs. 
        // We MUST return the encrypted blobs to the client, let the client pass them to the 
        // Zero-Trust Worker for bulk decryption, and then the client can render the charts.

        return {
            metrics: {
                totalEmployees,
                assignedSalaries,
                totalRuns
            },
            history: runHistory
        };
    }
}

module.exports = ZKPayrollService;
