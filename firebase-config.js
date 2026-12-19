// Paste your own values from Firebase Console > Project settings > Your apps > Web app
const liveConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// Optional: a second, free Firebase project just for testing on the /staging/ site.
// Leave as null to let staging use the live project.
const stagingConfig = null;

// The same file lives on every branch. Pages under /staging/ use the staging project if you set one,
// so merging staging into main never overwrites the live settings.
const onStaging = location.pathname.includes("/staging/");
export const firebaseConfig = onStaging && stagingConfig ? stagingConfig : liveConfig;

// reCAPTCHA Enterprise site key for App Check (Firebase Console > App Check > Apps).
// App Check stays off while this starts with YOUR_.
export const RECAPTCHA_SITE_KEY = "YOUR_RECAPTCHA_ENTERPRISE_SITE_KEY";

// WhatsApp number in international format, no plus sign (example: 2348012345678)
export const WHATSAPP = "234XXXXXXXXXX";
