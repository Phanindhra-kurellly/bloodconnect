// In-app alerts. Alerts are created by the action that causes them (see donors.js,
// blood-requests.js) and firestore.rules only accepts fixed wording for real events.
import { db, doc, collection, query, where, orderBy, limit, onSnapshot, updateDoc, serverTimestamp } from "./firebase.js";

export const makeNotification = (recipientId, type, message, link) =>
  ({ recipientId, type, message, link, read: false, createdAt: serverTimestamp() });

// Stored links keep their original values; this maps them to the static pages.
const PAGES = {
  "/find?tab=requests": "find-donors.html?tab=requests",
  "/requests": "blood-requests.html",
  "/contact-requests": "contact-requests.html",
};
export const pageForLink = (link) => PAGES[link] || "notifications.html";

export const watchNotifications = (uid, onRows, onError) => onSnapshot(
  query(collection(db, "notifications"), where("recipientId", "==", uid), orderBy("createdAt", "desc"), limit(50)),
  (s) => onRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);

export const markRead = (n) =>
  n.read ? Promise.resolve() : updateDoc(doc(db, "notifications", n.id), { read: true }).catch(() => {});

// ---------- Device alerts (only while a BloodConnect tab is open) ----------
const PREF = "bc-device-alerts";
const pref = () => { try { return localStorage.getItem(PREF) === "on"; } catch { return false; } };
const swUrl = new URL("../sw.js", import.meta.url).href;

export async function enableDeviceAlerts() {
  if (!("Notification" in window) || !("serviceWorker" in navigator)) throw new Error("This browser does not support notifications.");
  if ((await Notification.requestPermission()) !== "granted") throw new Error("Notification permission was not granted.");
  await navigator.serviceWorker.register(swUrl);
  try { localStorage.setItem(PREF, "on"); } catch { /* private mode */ }
}

export async function showDeviceAlert(n) {
  if (!pref() || !("Notification" in window) || Notification.permission !== "granted") return;
  try {
    const reg = await navigator.serviceWorker.register(swUrl);
    await navigator.serviceWorker.ready;
    await reg.showNotification("BloodConnect", {
      body: n.message,
      icon: new URL("../assets/icons/favicon.svg", import.meta.url).href,
      data: { link: new URL(`../${pageForLink(n.link)}`, import.meta.url).href },
    });
  } catch { /* the in-app list still shows it */ }
}
