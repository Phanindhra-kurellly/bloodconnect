// Admin data access. Every operation here is checked again by firestore.rules
// (isAdmin), so changing this file in a browser gives no extra power.
import {
  auth, db, doc, collection, getDoc, getDocs, writeBatch, updateDoc, query, where, orderBy, limit,
  startAfter, serverTimestamp, getCountFromServer,
} from "./firebase.js";
import { makeNotification } from "./notifications.js";
import { markExpired, isPastDue } from "./blood-requests.js";
import { todayIST, UserError } from "./utils.js";

const count = async (name, ...c) =>
  (await getCountFromServer(query(collection(db, name), ...c))).data().count;
const rows = (snap) => snap.docs.map((d) => ({ id: d.id, ...d.data() }));

export async function overview() {
  const [allUsers, deleted, donors, activeRequests, completedRequests, openReports, reports, limits] = await Promise.all([
    count("users"),
    count("users", where("deleted", "==", true)),
    count("donorProfiles", where("consent", "==", true)),
    count("bloodRequests", where("status", "==", "active"), where("requiredDate", ">=", todayIST())),
    count("bloodRequests", where("status", "==", "fulfilled")),
    count("reports", where("status", "==", "open")),
    getDocs(query(collection(db, "reports"), where("status", "==", "open"), orderBy("createdAt", "desc"), limit(200))),
    getDocs(query(collection(db, "rateLimits"), orderBy("lastAt", "desc"), limit(50))),
  ]);
  const perUser = {};
  reports.forEach((r) => { const id = r.data().reportedUserId; perUser[id] = (perUser[id] || 0) + 1; });
  const names = { contact: "contact requests", breq: "blood requests", report: "reports" };
  const atLimit = rows(limits).filter((l) => {
    const max = l.kind === "contact" ? { h: 3, d: 10 } : { h: 5, d: 5 };
    const age = Date.now() - (l.lastAt?.toMillis?.() ?? 0);
    return age < 864e5 && (l.hourCount >= max.h || l.dayCount >= max.d);
  }).map((l) => ({ uid: l.uid, what: names[l.kind], at: l.lastAt }));
  return {
    users: allUsers - deleted, donors, activeRequests, completedRequests, openReports, atLimit,
    flaggedUsers: Object.entries(perUser).filter(([, n]) => n >= 3).map(([uid, n]) => ({ uid, reports: n })),
  };
}

export async function listUsers(cursor) {
  const c = [orderBy("createdAt", "desc")];
  if (cursor) c.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, "users"), ...c, limit(50)));
  const users = await Promise.all(snap.docs.map(async (d) => {
    const [blocked, admin] = await Promise.all([getDoc(doc(db, "blocked", d.id)), getDoc(doc(db, "admins", d.id))]);
    return { uid: d.id, ...d.data(), disabled: blocked.exists(), admin: admin.exists() || d.id === auth.currentUser.uid };
  }));
  return { users, cursor: snap.size === 50 ? snap.docs[snap.docs.length - 1] : null };
}

// Disabling stops all reading and writing of other people's data (enforced by rules).
// It cannot block the login itself; do that in Firebase console > Authentication.
export async function setUserDisabled(uid, disabled) {
  if (uid === auth.currentUser.uid) throw new UserError("You cannot disable your own account.");
  const batch = writeBatch(db);
  const ref = doc(db, "blocked", uid);
  if (disabled) batch.set(ref, { blockedBy: auth.currentUser.uid, createdAt: serverTimestamp() });
  else batch.delete(ref);
  const donor = doc(db, "donorProfiles", uid);
  if ((await getDoc(donor)).exists()) batch.update(donor, { suspended: disabled });
  await batch.commit();
}

export async function listRequests(status) {
  const list = rows(await getDocs(query(collection(db, "bloodRequests"),
    where("status", "==", status), orderBy("createdAt", "desc"), limit(50))));
  const past = list.filter(isPastDue);
  await Promise.all(past.map((r) => markExpired(r.id)));
  return list.filter((r) => !past.includes(r));
}

export async function moderateRequest(request) {
  await updateDoc(doc(db, "bloodRequests", request.id), { status: "cancelled", moderated: true, updatedAt: serverTimestamp() });
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "notifications")), makeNotification(request.requesterId,
    "request_moderated", "One of your blood requests was closed by a moderator.", "/requests"));
  await batch.commit();
}

export const listReports = async (status) => rows(await getDocs(query(collection(db, "reports"),
  where("status", "==", status), orderBy("createdAt", "desc"), limit(50))));

export async function resolveReport(report, action) {
  const batch = writeBatch(db);
  if (action === "suspend") {
    const donor = doc(db, "donorProfiles", report.reportedUserId);
    if ((await getDoc(donor)).exists()) batch.update(donor, { suspended: true });
  }
  batch.update(doc(db, "reports", report.id), {
    status: action === "suspend" ? "resolved" : "dismissed",
    resolvedBy: auth.currentUser.uid, resolvedAt: serverTimestamp(),
  });
  await batch.commit();
}
