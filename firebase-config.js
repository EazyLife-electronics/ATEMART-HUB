// ÀtẹMart's independent Firebase web configuration.
// Public Firebase client settings; never place service-account keys or private secrets here.
const liveConfig = {
  apiKey: "AIzaSyDAmcKTGnV6lRQUD73NosyGBJ7cEIdoby0",
  authDomain: "atemart-hub.firebaseapp.com",
  projectId: "atemart-hub",
  messagingSenderId: "694842133344",
  appId: "1:694842133344:web:4fa8b90926918c35a8ac05"
};

// Optional: a separate Firebase project for /staging/.
// Leave null until a second project is intentionally created.
const stagingConfig = null;

// The same file lives on every branch. Staging uses its own project only when configured.
const onStaging = location.pathname.includes("/staging/");
export const firebaseConfig = onStaging && stagingConfig ? stagingConfig : liveConfig;

// App Check remains disabled until the ÀtẹMart site key is configured.
export const RECAPTCHA_SITE_KEY = "YOUR_RECAPTCHA_ENTERPRISE_SITE_KEY";

// WhatsApp number in international format, no plus sign.
// Replace this placeholder after confirming the business WhatsApp number.
export const WHATSAPP = "2347051548082";
