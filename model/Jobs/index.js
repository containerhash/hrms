const applicantModel = require('./Applicant');
const { Onboarding, onboardingStatus, historyAction } = require('./Onboarding');
const { ApplicationHistory } = require('./ApplicationHistory');

module.exports = {
  // Models
  applicantModel,
  Onboarding,
  ApplicationHistory,
  
  // Constants
  onboardingStatus,
  historyAction
};
