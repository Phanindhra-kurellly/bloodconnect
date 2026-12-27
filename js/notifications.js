
import {
  db, doc, collection, query, where, limit,
  onSnapshot, updateDoc, serverTimestamp
} from "./firebase.js";

export const makeNotification = (recipientId, type, message, link) => ({
  recipientId,
  type,
  message,
  link,
  read: false,
  createdAt: serverTimestamp()
});

const PAGES = {
  "/find?tab=requests": "find-donors.html?tab=requests",
  "/requests": "blood-requests.html",
  "/contact-requests": "contact-requests.html",
};

export const pageForLink = (link) =>
  PAGES[link] || "notifications.html";

// Retrieve notifications without requiring a composite index.
export const watchNotifications = (uid, onRows, onError) =>
  onSnapshot(
    query(
      collection(db, "notifications"),
      where("recipientId", "==", uid),
      limit(50)
    ),
    (s) => {
      const rows = s.docs.map((d) => ({
        id: d.id,
        ...d.data()
      }));

      rows.sort((a, b) => {
        const timeA = a.createdAt?.toMillis?.() || 0;
        const timeB = b.createdAt?.toMillis?.() || 0;
        return timeB - timeA;
      });

      onRows(rows);
    },
    onError
  );

export const markRead = (n) =>
  n.read
    ? Promise.resolve()
    : updateDoc(doc(db, "notifications", n.id), {
        read: true
      }).catch((e) => console.error("Mark notification read:", e));

// Device alerts
const PREF = "bc-device-alerts";

const pref = () => {
  try {
    return localStorage.getItem(PREF) === "on";
  } catch {
    return false;
  }
};

const swUrl = new URL("../sw.js", import.meta.url).href;

export async function enableDeviceAlerts() {
  if (!("Notification" in window) ||
      !("serviceWorker" in navigator)) {
    throw new Error("This browser does not support notifications.");
  }

  if ((await Notification.requestPermission()) !== "granted") {
    throw new Error("Notification permission was not granted.");
  }

  await navigator.serviceWorker.register(swUrl);

  try {
    localStorage.setItem(PREF, "on");
  } catch {}
}

export async function showDeviceAlert(n) {
  if (!pref() ||
      !("Notification" in window) ||
      Notification.permission !== "granted") return;

  try {
    const reg = await navigator.serviceWorker.register(swUrl);
    await navigator.serviceWorker.ready;

    await reg.showNotification("BloodConnect", {
      body: n.message,
      icon: new URL("../assets/icons/favicon.svg", import.meta.url).href,
      data: {
        link: new URL(`../${pageForLink(n.link)}`, import.meta.url).href
      }
    });
  } catch (e) {
    console.error("Device notification:", e);
  }
}
