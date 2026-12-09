// Single place where the Firebase SDK is loaded. To upgrade, change the version in
// the URLs below (all must match).
import { initializeApp } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";
import { firebaseConfig, RECAPTCHA_SITE_KEY, APPCHECK_DEBUG } from "./firebase-config.js";

export * from "https://www.gstatic.com/firebasejs/12.19.0/firebase-auth.js";
export {
  doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, deleteField, writeBatch,
  query, where, orderBy, limit, startAfter, onSnapshot, serverTimestamp, getCountFromServer,
} from "https://www.gstatic.com/firebasejs/12.19.0/firebase-firestore.js";

export const isConfigured = !!firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("YOUR_");

export const app = initializeApp(firebaseConfig);

// App Check must be initialised before other Firebase services are used.
if (isConfigured && RECAPTCHA_SITE_KEY) {
  if (APPCHECK_DEBUG) self.FIREBASE_APPCHECK_DEBUG_TOKEN = true;
  const { initializeAppCheck, ReCaptchaV3Provider } =
    await import("https://www.gstatic.com/firebasejs/12.19.0/firebase-app-check.js");
  initializeAppCheck(app, {
    provider: new ReCaptchaV3Provider(RECAPTCHA_SITE_KEY),
    isTokenAutoRefreshEnabled: true,
  });
}

export const auth = getAuth(app);
export const db = getFirestore(app);
