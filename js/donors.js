// Donor profiles, donor search, contact requests and reports.
// (Replaces createContactRequest, respondContactRequest, revealContact and reportUser.)
import {
  auth, db, doc, collection, getDoc, getDocs, setDoc, writeBatch, deleteField, updateDoc,
  query, where, orderBy, limit, startAfter, onSnapshot, serverTimestamp,
} from "./firebase.js";
import { getProfile, commitLimited } from "./database.js";
import { makeNotification } from "./notifications.js";
import { UserError, errorMessage, fmtDate } from "./utils.js";
import { h, openModal, busy, showAlert, options } from "./ui.js";
import { REPORT_REASONS } from "./constants.js";

export const PAGE_SIZE = 10;
const donorRef = (uid) => doc(db, "donorProfiles", uid);

export const listedFilters = () => [
  where("consent", "==", true), where("suspended", "==", false),
  where("available", "==", true), where("acceptingRequests", "==", true),
];

export async function getDonorProfile(uid) {
  const s = await getDoc(donorRef(uid));
  return s.exists() ? s.data() : null;
}
// The document id is the user id, so one person can never be registered twice.
export const saveDonorProfile = (data) => setDoc(donorRef(data.uid), { ...data, updatedAt: serverTimestamp() });
export const withdrawConsent = (uid) => updateDoc(donorRef(uid), {
  consent: false, mapVisible: false, lat: deleteField(), lng: deleteField(), updatedAt: serverTimestamp(),
});

export async function searchDonors({ bloodGroup, state, district, city, locality }, cursor) {
  const c = [...listedFilters(),
    where("bloodGroup", "==", bloodGroup), where("state", "==", state), where("district", "==", district)];
  if (city) c.push(where("city", "==", city));
  if (city && locality) c.push(where("locality", "==", locality));
  c.push(orderBy("updatedAt", "desc"));
  if (cursor) c.push(startAfter(cursor));
  const snap = await getDocs(query(collection(db, "donorProfiles"), ...c, limit(PAGE_SIZE)));
  return {
    rows: snap.docs.map((d) => d.data()).filter((d) => d.uid !== auth.currentUser.uid),
    cursor: snap.docs[snap.docs.length - 1] || null,
    more: snap.size === PAGE_SIZE,
  };
}

// ---------- contact requests ----------
const DAY = 864e5;

export async function sendContactRequest(donor) {
  const user = auth.currentUser;
  const uid = user.uid;
  const token = await user.getIdTokenResult();
  if (!token.claims.email_verified) {
    throw new UserError("Please verify your email first. Open the link we emailed you, then tap 'I verified my email' on your profile.");
  }
  if (donor.uid === uid) throw new UserError("You cannot send a request to yourself.");
  const me = await getProfile(uid);
  if (!me?.fullName) throw new UserError("Complete your profile first.");

  const fresh = await getDonorProfile(donor.uid).catch(() => null);
  if (!fresh || !fresh.consent || fresh.suspended || !fresh.available || !fresh.acceptingRequests) {
    throw new UserError("This donor is not accepting requests right now.");
  }
  const id = `${uid}_${donor.uid}`;
  const ref = doc(db, "contactRequests", id);
  const old = await getDoc(ref);
  if (old.exists()) {
    const p = old.data();
    const mayAskAgain =
      (p.status === "rejected" && Date.now() - p.createdAt.toMillis() > 7 * DAY) ||
      (p.status === "accepted" && Date.now() - p.respondedAt.toMillis() > 14 * DAY);
    if (!mayAskAgain) throw new UserError("You already sent this donor a request. Please wait for a reply.");
  }
  await commitLimited("contact", donor.uid, (batch) => {
    batch.set(ref, {
      donorId: donor.uid, requesterId: uid, donorName: fresh.displayName,
      requesterName: me.fullName.split(" ")[0], status: "pending",
      createdAt: serverTimestamp(), respondedAt: null,
    });
    batch.set(doc(db, "notifications", `new_${id}`),
      makeNotification(donor.uid, "contact_request", "You have a new contact request.", "/contact-requests"));
  });
}


export const watchContactRequests = (field, uid, onRows, onError) =>
  onSnapshot(
    query(
      collection(db, "contactRequests"),
      where(field, "==", uid),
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


export async function respondContactRequest(request, accept) {
  const batch = writeBatch(db);
  batch.update(doc(db, "contactRequests", request.id),
    { status: accept ? "accepted" : "rejected", respondedAt: serverTimestamp() });
  batch.set(doc(db, "notifications", `reply_${request.requesterId}_${request.donorId}`),
    makeNotification(request.requesterId,
      accept ? "request_accepted" : "request_rejected",
      accept ? "A donor accepted your contact request." : "A donor could not accept your contact request.",
      "/contact-requests"));
  await batch.commit();
}

// Returns the OTHER person's number. firestore.rules allows this read only for an
// accepted request, for 14 days.
export async function revealContact(request) {
  const uid = auth.currentUser.uid;
  const iAmDonor = uid === request.donorId;
  if (request.status !== "accepted") throw new UserError("The donor has not accepted this request.");
  if (request.respondedAt && Date.now() - request.respondedAt.toMillis() > 14 * DAY) {
    throw new UserError("This approval has expired. Send a new request.");
  }
  const s = await getDoc(doc(db, "users", iAmDonor ? request.requesterId : request.donorId, "private", "contact"));
  if (!s.exists()) throw new UserError("Contact not available.");
  return { phone: s.data().phone, name: iAmDonor ? request.requesterName : request.donorName };
}

// ---------- reports ----------
export async function reportUser(reportedUserId, reason, details) {
  const uid = auth.currentUser.uid;
  if (reportedUserId === uid) throw new UserError("You cannot report yourself.");
  const ref = doc(db, "reports", `${uid}_${reportedUserId}`);
  if ((await getDoc(ref)).exists()) throw new UserError("You already reported this person.");
  await commitLimited("report", reportedUserId, (batch) => batch.set(ref, {
    reporterId: uid, reportedUserId, reason, details: details.trim().slice(0, 300),
    status: "open", createdAt: serverTimestamp(),
  }));
}

// ---------- donor card and dialogs (used by search and map) ----------
export function openRequestDialog(donor, onDone) {
  openModal("Send contact request?", (close) => {
    const error = h("p", { hidden: true });
    const send = h("button", { type: "button", class: "btn btn-primary grow" }, "Send request");
    send.addEventListener("click", () => busy(send, "Sending…", async () => {
      showAlert(error, "");
      try { await sendContactRequest(donor); close(); onDone?.(); }
      catch (e) { showAlert(error, errorMessage(e)); }
    }));
    return h("div", { class: "stack-sm small" },
      h("p", {}, `${donor.displayName} will get a notification and can accept or decline. You will not see their number unless they accept.`),
      h("p", { class: "strong" }, "If they accept, you and the donor can both see each other's mobile number."),
      error,
      h("div", { class: "row" }, send, h("button", { type: "button", class: "btn btn-outline", onclick: close }, "Cancel")));
  });
}

export function openReportDialog(donor, onDone) {
  openModal("Report this donor", (close) => {
    const error = h("p", { hidden: true });
    const reason = h("select", { id: "rr", class: "input" });
    options(reason, REPORT_REASONS);
    const details = h("textarea", { id: "rd", rows: "3", maxlength: "300", class: "input" });
    const send = h("button", { type: "button", class: "btn btn-primary grow" }, "Submit report");
    send.addEventListener("click", () => busy(send, "Sending…", async () => {
      showAlert(error, "");
      try { await reportUser(donor.uid, reason.value, details.value); close(); onDone?.(); }
      catch (e) { showAlert(error, errorMessage(e)); }
    }));
    return h("div", { class: "stack-sm" },
      h("div", {}, h("label", { class: "label", for: "rr" }, "Reason"), reason),
      h("div", {}, h("label", { class: "label", for: "rd" }, "Details (optional)"), details),
      error,
      h("div", { class: "row" }, send, h("button", { type: "button", class: "btn btn-outline", onclick: close }, "Cancel")));
  });
}

export function donorCard(donor, extra) {
  const actions = h("div", { class: "actions" });
  const request = h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () =>
    openRequestDialog(donor, () => request.replaceWith(h("span", { class: "ok-text" }, "Request sent. Track it under Contact requests."))) }, "Request contact");
  const report = h("button", { type: "button", class: "link-muted", onclick: () =>
    openReportDialog(donor, () => report.replaceWith(h("span", { class: "muted small" }, "Reported"))) }, "Report");
  actions.append(request, report);
  return h("article", { class: "card" },
    h("div", { class: "split top" },
      h("div", { class: "min0" },
        h("h3", { class: "h-lg" }, donor.displayName),
        h("p", { class: "sub" }, [donor.locality, donor.city, donor.district].filter(Boolean).join(", "))),
      h("span", { class: "blood-tag" }, donor.bloodGroup)),
    h("p", { class: "small mt-2" }, h("span", { class: "ok-text" }, "Available"),
      ` · profile updated ${fmtDate(donor.updatedAt)}`, extra ? ` · ${extra}` : ""),
    actions);
}
