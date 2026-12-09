export const APP_NAME = "PaySplit";

/**
 * Signed-in user shown in the app header.
 * Placeholder until the auth API supplies the real profile.
 */
export const DEMO_USER = {
  firstName: "Paul",
  fullName: "Paul Clarke",
  tier: "Tier 1",
  avatarUrl: "/images/app/avatar-paul.png",
  account: {
    number: "1029384756",
    maskedNumber: "*****2345",
    bankName: "Providus Bank / PaySplit",
  },
};

/** Where "Contact support" sends email. Placeholder until the support address is confirmed. */
export const SUPPORT_EMAIL = "support@paysplit.app";
