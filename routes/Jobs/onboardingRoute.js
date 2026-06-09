const express = require('express');
const router = express.Router();
const { verifyToken } = require('../../middleware/authentication');
const {
  createOnboarding,
  sendOnboardingInvite,
  getOnboarding,
  getOnboardingsByStatus,
  updateOnboarding,
  completeOnboarding,
  markAsDidNotJoin,
  deleteOnboarding,
  createOnboardingTemplate
} = require('../../controller/Jobs/onboardingController');

// Create new onboarding
router.post('/', verifyToken, createOnboarding);

// Send onboarding invitation email
router.post('/:onboardingId/send-invite', verifyToken, sendOnboardingInvite);

// Get onboarding details by ID
router.get('/:id', verifyToken, getOnboarding);

// Get onboardings by status
router.get('/', verifyToken, getOnboardingsByStatus);

// Update onboarding details
router.patch('/:id', verifyToken, updateOnboarding);

// Complete onboarding and create employee
router.post('/:id/complete', verifyToken, completeOnboarding);

// Mark onboarding as did not join
router.post('/:id/did-not-join', verifyToken, markAsDidNotJoin);

// Delete onboarding record
router.delete('/:id', verifyToken, deleteOnboarding);

// Create onboarding email template
router.post('/templates', verifyToken, createOnboardingTemplate);

module.exports = router;
