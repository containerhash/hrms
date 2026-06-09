const DesignationModel = require("../model/Designation/Designation");
const Logger = require("../../logger")("designationValidation");

/**
 * Validates if a designation level is valid for the given designation
 * @param {string} designationId - The designation ID
 * @param {number} designationLevel - The designation level to validate
 * @param {Object} designationDoc - Optional pre-fetched designation document
 * @returns {Promise<{isValid: boolean, error?: string}>}
 */
const validateDesignationLevel = async (designationId, designationLevel, designationDoc = null) => {
  try {
    if (!designationId) {
      return { isValid: false, error: "Designation ID is required" };
    }

    // Use provided designation document or fetch from database
    const designation = designationDoc || await DesignationModel.findById(designationId);
    if (!designation) {
      return { isValid: false, error: "Designation not found" };
    }

    // For single-level designations, level should be null or undefined
    if (designation.type === "single") {
      if (designationLevel !== null && designationLevel !== undefined) {
        return {
          isValid: false,
          error: `Designation '${designation.title}' is single-level and should not have a level`
        };
      }
      return { isValid: true };
    }

    // For multi-level designations, level should be valid
    if (designation.type === "multi") {
      if (designationLevel === null || designationLevel === undefined) {
        return {
          isValid: false,
          error: `Designation '${designation.title}' is multi-level and requires a level`
        };
      }

      // Check if level exists in designation's levels array
      const levelExists = designation.levels.some(
        (level) => level.level === designationLevel
      );

      if (!levelExists) {
        const availableLevels = designation.levels.map(l => l.level);
        return {
          isValid: false,
          error: `Level ${designationLevel} does not exist for designation '${designation.title}'. Available levels: ${availableLevels.join(", ")}`
        };
      }

      return { isValid: true };
    }

    return { isValid: false, error: "Invalid designation type" };
  } catch (error) {
    Logger.printError(error, "validateDesignationLevel");
    return { isValid: false, error: "Validation failed due to server error" };
  }
};

/**
 * Validates and cleans designation level data for an employee
 * @param {string} designationId - The designation ID
 * @param {number} designationLevel - The designation level to validate and clean
 * @param {Object} designationDoc - Optional pre-fetched designation document
 * @returns {Promise<{isValid: boolean, cleanedLevel?: number|null, error?: string}>}
 */
const validateAndCleanDesignationLevel = async (designationId, designationLevel, designationDoc = null) => {
  const validation = await validateDesignationLevel(designationId, designationLevel, designationDoc);

  if (!validation.isValid) {
    return validation;
  }

  // For single-level designations, always return null
  if (designationDoc && designationDoc.type === "single") {
    return { isValid: true, cleanedLevel: null };
  }

  // For multi-level designations, return validated level
  return { isValid: true, cleanedLevel: designationLevel };
};

module.exports = {
  validateDesignationLevel,
  validateAndCleanDesignationLevel,
};
