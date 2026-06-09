
/**
 * Utility for mapping performance-related entities, specifically for role matching
 */

const formatRoman = (num) => {
    if (!num) return "";
    const roman = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X"];
    return roman[num - 1] || num.toString();
};

const normalizeRoleName = (name) => {
    if (!name) return "";
    return name.toLowerCase()
        .replace(/\s+/g, " ") // Collapse multiple spaces to one
        .trim();
};

/**
 * Robust matching of a user's designation to a role profile in settings
 * @param {Array} roleProfiles - Array of role profiles from settings
 * @param {Object} options - { designationId, designationLevel, designationTitle }
 * @returns {Object|null} The matched role profile
 */
const matchRoleProfile = (roleProfiles, { designationId, designationLevel, designationTitle }) => {
    if (!roleProfiles || !Array.isArray(roleProfiles)) return null;

    // Strategy 1: Exact ID match (ObjectId or string)
    let profile = roleProfiles.find(rp =>
        rp.roleId?.toString() === designationId?.toString() ||
        rp.roleId === designationId
    );
    if (profile) return profile;

    // Strategy 2: Name matching (Fallback)
    if (designationTitle) {
        const normalizedTitle = normalizeRoleName(designationTitle);

        // Level variants to check
        const possibleDesignationNames = [];
        if (designationLevel) {
            possibleDesignationNames.push(normalizeRoleName(`${designationTitle} ${designationLevel}`));
            possibleDesignationNames.push(normalizeRoleName(`${designationTitle} ${formatRoman(designationLevel)}`));
        } else {
            possibleDesignationNames.push(normalizedTitle);
        }

        profile = roleProfiles.find(rp => {
            const normalizedRpRole = normalizeRoleName(rp.role);

            // 1. Direct match after normalization
            if (possibleDesignationNames.includes(normalizedRpRole)) return true;

            // 2. Base title match with flexible level parsing
            const romanPattern = /\s+[ivx]+$/i;
            const digitPattern = /\s+\d+$/;

            const rpBaseRole = normalizedRpRole.replace(romanPattern, "").replace(digitPattern, "").trim();
            const userBaseRole = normalizedTitle.replace(romanPattern, "").replace(digitPattern, "").trim();

            if (rpBaseRole === userBaseRole) {
                // Extract level from rp.role
                const rpLevelMatch = normalizedRpRole.match(/\s+([ivx\d]+)$/i);
                if (rpLevelMatch) {
                    const rpLevelStr = rpLevelMatch[1].toUpperCase();
                    const userLevelStr = designationLevel ? formatRoman(designationLevel) : "";
                    const userLevelNum = designationLevel ? designationLevel.toString() : "";

                    if (rpLevelStr === userLevelStr || rpLevelStr === userLevelNum) return true;
                } else if (!designationLevel) {
                    return true; // Both have no level
                }
            }
            return false;
        });
    }

    return profile || null;
};

module.exports = {
    formatRoman,
    normalizeRoleName,
    matchRoleProfile
};
