import { initPage } from "../main.js";
import { watchMyRequests, updateBloodRequest, markExpired, isPastDue } from "../blood-requests.js";
import { $, h, mount, loader, emptyState, statusBadge, showAlert, busy, openModal, options } from "../ui.js";
import { fmtDate, todayIST, errorMessage } from "../utils.js";
import { URGENCY } from "../constants.js";

const { user } = await initPage({ access: "user" });
const list = $("#list"), error = $("#error");
const expiring = new Set();

async function change(id, patch) {
  showAlert(error, "");
  try { await updateBloodRequest(id, patch); return true; }
  catch (e) { showAlert(error, errorMessage(e)); return false; }
}

function edit(r) {
  openModal("Edit request", (close) => {
    const date = h("input", { id: "ed", type: "date", min: todayIST(), max: todayIST(60), class: "input" });
    date.value = r.requiredDate;
    const urgency = h("select", { id: "eu", class: "input" });
    options(urgency, URGENCY, { selected: r.urgency });
    const note = h("textarea", { id: "en", rows: "3", maxlength: "300", class: "input" });
    note.value = r.note || "";
    const err = h("p", { hidden: true });
    const save = h("button", { type: "button", class: "btn btn-primary block", onclick: () => busy(save, "Saving…", async () => {
      showAlert(err, "");
      try {
        await updateBloodRequest(r.id, { requiredDate: date.value, urgency: urgency.value, note: note.value });
        close();
      } catch (e) { showAlert(err, errorMessage(e)); }
    }) }, "Save changes");
    return h("div", { class: "stack-sm" },
      h("div", {}, h("label", { class: "label", for: "ed" }, "Date needed"), date),
      h("div", {}, h("label", { class: "label", for: "eu" }, "Urgency"), urgency),
      h("div", {}, h("label", { class: "label", for: "en" }, "Extra information"), note),
      err, save);
  });
}

function card(r) {
  const status = isPastDue(r) ? "expired" : r.status;
  return h("article", { class: "card" },
    h("div", { class: "split" }, h("h2", { class: "strong" }, `${r.bloodGroup} at ${r.hospitalName}`), statusBadge(status)),
    h("p", { class: "sub" }, `${r.city}, ${r.district} · needed by ${fmtDate(r.requiredDate)} · ${r.urgency}`),
    r.note && h("p", { class: "small mt-2" }, r.note),
    status === "active" && h("div", { class: "row wrap mt-3" },
      h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () => change(r.id, { status: "fulfilled" }) }, "Mark fulfilled"),
      h("button", { type: "button", class: "btn btn-outline btn-sm", onclick: () => edit(r) }, "Edit"),
      h("button", { type: "button", class: "btn btn-outline btn-sm", onclick: () => window.confirm("Cancel this request?") && change(r.id, { status: "cancelled" }) }, "Cancel")));
}

mount(list, loader());
watchMyRequests(user.uid, (rows) => {
  rows.filter(isPastDue).forEach((r) => { if (!expiring.has(r.id)) { expiring.add(r.id); markExpired(r.id); } });
  mount(list, rows.length ? rows.map(card) : emptyState("No requests yet", "Post a request so matching donors nearby are alerted."));
}, (err) => {
  console.error("Blood requests loading error:", err);

  showAlert(
    error,
    `Could not load your requests: ${err.code || err.message}`
  );

  mount(list);
});