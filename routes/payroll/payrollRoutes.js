const express = require('express');
const router = express.Router();
const ZKPayrollService = require('../../service/payroll/zkPayrollService');

// GET /api/payroll/

// Lists all employees with encrypted records
router.get('/', async (req, res) => {
    try {
        const result = await ZKPayrollService.listEmployees();
        res.status(200).json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// GET /api/payroll/dashboard
// Fetch high-level numbers and basic historical records for the dashboard
router.get('/dashboard', async (req, res) => {
    try {
        const result = await ZKPayrollService.getDashboardMetrics();
        res.status(200).json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ==========================================
// 2. Payroll Components (Earnings/Deductions)
// ==========================================

// GET /api/payroll/components
router.get('/components', async (req, res) => {
    try {
        const components = await ZKPayrollService.getComponents();
        res.status(200).json({ success: true, data: components });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// POST /api/payroll/components
router.post('/components', async (req, res) => {
    try {
        const component = await ZKPayrollService.createComponent(req.body);
        res.status(201).json({ success: true, data: component });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// PUT /api/payroll/components/:id
router.put('/components/:id', async (req, res) => {
    try {
        const component = await ZKPayrollService.updateComponent(req.params.id, req.body);
        if (!component) return res.status(404).json({ success: false, message: 'Component not found' });
        res.status(200).json({ success: true, data: component });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// DELETE /api/payroll/components/:id
router.delete('/components/:id', async (req, res) => {
    try {
        const component = await ZKPayrollService.deleteComponent(req.params.id);
        if (!component) return res.status(404).json({ success: false, message: 'Component not found' });
        res.status(200).json({ success: true, message: 'Component deleted successfully' });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ==========================================
// 3. Employee Salary Assignments (Encrypted)
// ==========================================

// GET /api/payroll/salary/:employeeId
// Fetches the decrypted full salary structure (base + component overrides)
router.get('/salary/:employeeId', async (req, res) => {
    try {
        const { employeeId } = req.params;
        const result = await ZKPayrollService.getDecryptedPayroll(employeeId);
        res.status(200).json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// POST /api/payroll/salary
// Assign or update salary structure (Encrypted)
router.post('/salary', async (req, res) => {
    try {
        const result = await ZKPayrollService.assignSalary(req.body);
        res.status(201).json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// ==========================================
// 4. Monthly Payroll Run Logic
// ==========================================

// POST /api/payroll/run
// Trigger a monthly payroll computation for all active employees
router.post('/run', async (req, res) => {
    try {
        const { month } = req.body;
        const result = await ZKPayrollService.processMonthlyPayroll(month, "Admin"); // TODO: use user from Zero Trust header
        res.status(201).json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

// GET /api/payroll/run/:month
// Fetch the results of a specific payroll run
router.get('/run/:month', async (req, res) => {
    try {
        const result = await ZKPayrollService.getPayrollRun(req.params.month);
        res.status(200).json({ success: true, data: result });
    } catch (error) {
        res.status(500).json({ success: false, message: error.message });
    }
});

module.exports = router;
