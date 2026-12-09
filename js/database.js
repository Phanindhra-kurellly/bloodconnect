// Profile, phone number, account deletion and rate-limited writes.
// (Replaces the saveProfile, getMyContact and deleteAccount Cloud Functions.)
import {
  auth, db, doc, collection, getDoc, getDocs, setDoc, deleteDoc, writeBatch, query, where, limit,
  serverTimestamp, EmailAuthProvider, reauthenticateWithCredential, deleteUser, updateProfile,
} from "./firebase.js";
import { UserError, cleanText, normalizePhone } from "./utils.js";

const userRef = (uid) => doc(db, "users", uid);
const contactRef = (uid) => doc(db, "users", uid, "private", "contact");

export async function getProfile(uid) {
  const s = await getDoc(userRef(uid));
  return s.exists() ? s.data() : null;
}
export async function getPhone(uid) {
  const s = await getDoc(contactRef(uid));
  return s.exists() ? s.data().phone : "";
}

export async function saveProfile({ fullName, phone }) {
  const name = cleanText(fullName);
  if (name.length < 2 || name.length > 60) throw new UserError("Name must be 2 to 60 characters.");
  const digits = normalizePhone(phone);
  if (!digits) throw new UserError("Enter a valid 10-digit Indian mobile number.");

  const user = auth.currentUser;
  const token = await user.getIdTokenResult();
  const old = await getProfile(user.uid);
  if (old?.deleted) throw new UserError("This account is being deleted. Use Delete account to finish.");

  const batch = writeBatch(db);
  batch.set(userRef(user.uid), {
    fullName: name,
    email: token.claims.email ?? null,
    role: old?.role ?? "user",
    emailVerified: token.claims.email_verified === true,
    createdAt: old?.createdAt ?? serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(contactRef(user.uid), { phone: digits, updatedAt: serverTimestamp() });
  await batch.commit();
  await updateProfile(user, { displayName: name });
}

// Keeps the "verified" flag shown to admins in step with the login token.
export async function syncVerifiedFlag() {
  const user = auth.currentUser;
  const old = await getProfile(user.uid);
  if (!old || old.deleted) return;
  const token = await user.getIdTokenResult();
  const verified = token.claims.email_verified === true;
  if (old.emailVerified === verified) return;
  await setDoc(userRef(user.uid), {
    fullName: old.fullName, email: token.claims.email ?? null, role: old.role,
    emailVerified: verified, createdAt: old.createdAt, updatedAt: serverTimestamp(),
  });
}

async function deleteAll(name, field, uid) {
  for (;;) {
    const snap = await getDocs(query(collection(db, name), where(field, "==", uid), limit(10)));
    if (snap.empty) return;
    const batch = writeBatch(db);
    snap.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
}

// Removes everything tied to the signed-in user, then the login. Reports are kept for safety review.
export async function deleteAccount(password) {
  const user = auth.currentUser;
  await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
  // A marker with no personal data. It unlocks deletion of the other documents.
  await setDoc(userRef(user.uid), { deleted: true, deletedAt: serverTimestamp() });
  await deleteDoc(contactRef(user.uid));
  await deleteDoc(doc(db, "donorProfiles", user.uid));
  await deleteAll("notifications", "recipientId", user.uid);
  await deleteAll("contactRequests", "donorId", user.uid);
  await deleteAll("contactRequests", "requesterId", user.uid);
  await deleteAll("bloodRequests", "requesterId", user.uid);
  await deleteUser(user);
}

const LIMITS = {
  contact: { hour: 3, day: 10 },
  breq: { hour: 5, day: 5 },
  report: { hour: 5, day: 5 },
};
const TOO_MANY = "Too many attempts. Please try again later.";

/**
 * Commits `write(batch)` together with a rate-limit counter. firestore.rules rejects
 * the write without a valid counter, so the limit cannot be skipped.
 */
export async function commitLimited(kind, ref, write) {
  const uid = auth.currentUser.uid;
  const limitRef = doc(db, "rateLimits", `${uid}_${kind}`);
  const snap = await getDoc(limitRef);
  const old = snap.exists() ? snap.data() : null;
  const max = LIMITS[kind];

  // Each window is either continued or restarted. The server clock decides which is
  // legal, so if this device's clock is off we try the other possibility.
  const windows = (start, count, length, cap) => {
    if (!old) return [{ start: serverTimestamp(), count: 1 }];
    const expired = Date.now() - old[start].toMillis() > length;
    const restart = { start: serverTimestamp(), count: 1 };
    const keep = old[count] < cap ? { start: old[start], count: old[count] + 1 } : null;
    return (expired ? [restart, keep] : [keep, restart]).filter(Boolean);
  };
  const hours = windows("hourStart", "hourCount", 3600e3, max.hour);
  const days = windows("dayStart", "dayCount", 864e5, max.day);

  // Obviously over the limit: do not even try.
  const full = (start, count, length, cap) => old && old[count] >= cap && Date.now() - old[start].toMillis() < length - 300e3;
  if (full("hourStart", "hourCount", 3600e3, max.hour) || full("dayStart", "dayCount", 864e5, max.day)) {
    throw new UserError(TOO_MANY);
  }

  let lastError;
  for (const hr of hours) {
    for (const day of days) {
      const batch = writeBatch(db);
      batch.set(limitRef, {
        uid, kind, hourStart: hr.start, hourCount: hr.count, dayStart: day.start, dayCount: day.count,
        lastAt: serverTimestamp(), lastRef: ref,
      });
      write(batch);
      try { await batch.commit(); return; }
      catch (e) { if (e.code !== "permission-denied") throw e; lastError = e; }
    }
  }
  throw lastError;
}
