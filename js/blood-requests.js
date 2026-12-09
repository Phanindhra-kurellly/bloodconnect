// Blood requests. (Replaces createBloodRequest, updateBloodRequest and the nightly
// expireRequests job.)
import {
  auth, db, doc, collection, getDocs, setDoc, updateDoc, query, where, orderBy, limit,
  onSnapshot, serverTimestamp,
} from "./firebase.js";
import { getProfile, commitLimited } from "./database.js";
import { listedFilters } from "./donors.js";
import { makeNotification } from "./notifications.js";
import { UserError, cleanText, titleCase, todayIST, coarse, normalizeDistrict } from "./utils.js";
import { BLOOD_GROUPS, URGENCY } from "./constants.js";
import { DISTRICTS } from "./locations.js";

const URGENCY_VALUES = URGENCY.map((u) => u.value);
const col = () => collection(db, "bloodRequests");

const between = (v, label, min, max) => {
  const s = cleanText(v);
  if (s.length < min || s.length > max) throw new UserError(`${label} must be ${min} to ${max} characters.`);
  return s;
};
const checkDate = (v) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < todayIST() || v > todayIST(60)) {
    throw new UserError("Date must be today or within the next 60 days.");
  }
  return v;
};

export async function createBloodRequest(f, position) {
  const user = auth.currentUser;
  const token = await user.getIdTokenResult();
  if (!token.claims.email_verified) {
    throw new UserError("Please verify your email first. Open the link we emailed you, then tap 'I verified my email' on your profile.");
  }
  const me = await getProfile(user.uid);
  if (!me?.fullName) throw new UserError("Complete your profile first.");
  if (!BLOOD_GROUPS.includes(f.bloodGroup)) throw new UserError("Choose a valid blood group.");
  if (!URGENCY_VALUES.includes(f.urgency)) throw new UserError("Choose a valid urgency.");
  const note = cleanText(f.note);
  if (note.length > 300) throw new UserError("Text must be 0 to 300 characters.");

  const data = {
    requesterId: user.uid,
    requesterName: me.fullName.split(" ")[0],
    bloodGroup: f.bloodGroup,
    hospitalName: between(f.hospitalName, "Hospital name", 3, 80),
    state: between(f.state, "State", 2, 40),
    district: between(normalizeDistrict(f.state, f.district, DISTRICTS), "District", 2, 40),
    city: titleCase(between(f.city, "City", 2, 60)),
    requiredDate: checkDate(f.requiredDate),
    urgency: f.urgency,
    note,
    status: "active",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (position) Object.assign(data, { lat: coarse(position.lat), lng: coarse(position.lng) });

  // Recipients are fixed when the request is created (max 20); the rules only allow
  // alerts to people on this list.
  data.alertTo = await matchingDonorIds(data).catch(() => []);
  const ref = doc(col());
  await commitLimited("breq", ref.id, (batch) => batch.set(ref, data));
  await sendAlerts(ref.id, data).catch(() => {}); // the request itself is already posted
  return ref.id;
}

// Up to 20 available donors with the same group in the same district.
async function matchingDonorIds(r) {
  const snap = await getDocs(query(collection(db, "donorProfiles"), ...listedFilters(),
    where("bloodGroup", "==", r.bloodGroup), where("state", "==", r.state), where("district", "==", r.district),
    orderBy("updatedAt", "desc"), limit(21)));
  return snap.docs.map((d) => d.id).filter((id) => id !== r.requesterId).slice(0, 20);
}

// Generic text only.
const sendAlerts = (requestId, r) => Promise.allSettled(r.alertTo.map((id) =>
  setDoc(doc(db, "notifications", `br_${requestId}_${id}`),
    makeNotification(id, "blood_request", "A new blood request near you matches your blood group.", "/find?tab=requests"))));

export function updateBloodRequest(id, patch) {
  const upd = { updatedAt: serverTimestamp() };
  if (patch.status !== undefined) upd.status = patch.status;
  if (patch.urgency !== undefined) upd.urgency = patch.urgency;
  if (patch.requiredDate !== undefined) upd.requiredDate = checkDate(patch.requiredDate);
  if (patch.note !== undefined) {
    upd.note = cleanText(patch.note);
    if (upd.note.length > 300) throw new UserError("Text must be 0 to 300 characters.");
  }
  return updateDoc(doc(db, "bloodRequests", id), upd);
}

export const isPastDue = (r) => r.status === "active" && r.requiredDate < todayIST();

export const watchMyRequests = (uid, onRows, onError) => onSnapshot(
  query(col(), where("requesterId", "==", uid), orderBy("createdAt", "desc"), limit(50)),
  (s) => onRows(s.docs.map((d) => ({ id: d.id, ...d.data() }))), onError);

// There is no scheduled job without a server: the owner (or an admin) marks past
// requests "expired" when they next open them. Searches already exclude past dates.
export const markExpired = (id) =>
  updateDoc(doc(db, "bloodRequests", id), { status: "expired", updatedAt: serverTimestamp() }).catch(() => {});

export async function openRequests({ bloodGroup, district }, max = 20) {
  const c = [where("status", "==", "active")];
  if (bloodGroup) c.push(where("bloodGroup", "==", bloodGroup));
  if (district) c.push(where("district", "==", district));
  c.push(where("requiredDate", ">=", todayIST()), orderBy("requiredDate", "asc"), limit(max));
  const snap = await getDocs(query(col(), ...c));
  return snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((r) => r.requesterId !== auth.currentUser.uid);
}
