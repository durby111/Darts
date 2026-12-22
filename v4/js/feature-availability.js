/* Release availability, not a security boundary. Cloud brackets and accounts
   are off in this build, exactly as they are on the live site. */
export const FEATURE_AVAILABILITY = Object.freeze({ brackets: false, accounts: false });
export function isFeatureAvailable(feature) { return FEATURE_AVAILABILITY[feature] === true; }
export function featureLabel(feature) { return feature === 'brackets' ? 'Brackets' : 'Players & Records'; }
