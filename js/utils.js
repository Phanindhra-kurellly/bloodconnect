export const titleCase = (s) =>
  (s || "").trim().replace(/\s+/g, " ").toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());

export const cleanText = (s) => (s || "").trim().replace(/\s+/g, " ");

export const fmtDate = (ts) => {
  const d = ts?.toDate ? ts.toDate() : ts ? new Date(ts) : null;
  return d ? d.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "";
};

// Today (plus n days) in India Standard Time, matching the check in firestore.rules.
export const todayIST = (plusDays = 0) =>
  new Date(Date.now() + 5.5 * 3600e3 + plusDays * 864e5).toISOString().slice(0, 10);

// States with a district list keep the selected value; typed districts are normalised.
export const normalizeDistrict = (state, district, lists) =>
  lists[state] ? district : titleCase(district);

// Accepts 9876543210, +91 98765 43210, 09876543210, 91-9876543210. Returns 10 digits or "".
export function normalizePhone(v) {
  let p = String(v || "").replace(/[\s\-()]/g, "");
  if (p.startsWith("+91")) p = p.slice(3);
  else if (p.length === 12 && p.startsWith("91")) p = p.slice(2);
  else if (p.length === 11 && p.startsWith("0")) p = p.slice(1);
  return /^[6-9]\d{9}$/.test(p) ? p : "";
}

// ~1 km precision. Exact positions are never stored or sent.
export const coarse = (n) => Math.round(n * 100) / 100;

export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

// An error whose message is safe and useful to show to the user.
export class UserError extends Error {}

export function errorMessage(err) {
  if (err instanceof UserError) return err.message;
  const c = err?.code;
  if (c === "unavailable" || c === "auth/network-request-failed") return "No connection. Check your internet and try again.";
  if (c === "permission-denied") return "That action is not allowed. Reload the page and try again.";
  if (c === "failed-precondition") return "The search index is still being built or is missing. Try again in a few minutes.";
  if (c === "resource-exhausted") return "The free daily limit of this service has been reached. Please try again tomorrow.";
  if (c === "unauthenticated") return "Please reload the page or log in again.";
  return "Something went wrong. Please try again.";
}
