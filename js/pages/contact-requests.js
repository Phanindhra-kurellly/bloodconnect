import { initPage } from "../main.js";
import { watchContactRequests, respondContactRequest, revealContact } from "../donors.js";
import { $, h, mount, loader, emptyState, statusBadge, showAlert, busy } from "../ui.js";
import { fmtDate, errorMessage } from "../utils.js";

const { user } = await initPage({ access: "user" });
const error = $("#error");
const shown = {}; // id -> {phone, name}; kept in memory only
const data = { incoming: null, outgoing: null };

function card(r, incoming) {
  const other = incoming ? r.requesterName : r.donorName;
  const approvalTime = r.respondedAt?.toMillis?.();
  const expired = r.status === "accepted" && approvalTime && Date.now() - approvalTime > 14 * 864e5;
  const el = h("div", { class: "card" },
    h("div", { class: "split" },
      incoming ? h("p", {}, h("b", {}, r.requesterName), " wants to contact you") : h("p", {}, "Request to ", h("b", {}, r.donorName)),
      statusBadge(r.status)),
    h("p", { class: "hint" }, fmtDate(r.createdAt)));

  if (r.status === "pending" && incoming) {
    const answer = (button, accept) => busy(button, null, async () => {
      showAlert(error, "");
      try { await respondContactRequest(r, accept); } catch (e) { showAlert(error, errorMessage(e)); }
    });
    el.append(
      h("p", { class: "sub mt-2" }, `If you accept, you and ${r.requesterName} can see each other's mobile number.`),
      h("div", { class: "row mt-3" },
        h("button", { type: "button", class: "btn btn-primary btn-sm grow", onclick: (e) => answer(e.currentTarget, true) }, "Accept"),
        h("button", { type: "button", class: "btn btn-outline btn-sm grow", onclick: (e) => answer(e.currentTarget, false) }, "Decline")));
  }
  if (r.status === "pending" && !incoming) el.append(h("p", { class: "sub mt-2" }, "Waiting for the donor to reply."));
  if (expired) el.append(h("p", { class: "sub mt-2" }, "This approval has expired. Send a new request."));

  if (r.status === "accepted" && !expired) {
    if (shown[r.id]) {
      el.append(h("div", { class: "phone-box" },
        h("p", { class: "strong" }, `${shown[r.id].name}: `, h("a", { class: "underline", href: `tel:+91${shown[r.id].phone}` }, shown[r.id].phone)),
        h("p", { class: "mt-1 muted-dark" }, "Meet at a licensed hospital or blood bank. Never pay for blood or donation.")));
    } else {
      el.append(h("button", { type: "button", class: "btn btn-primary btn-sm mt-3", onclick: (e) => busy(e.currentTarget, null, async () => {
        showAlert(error, "");
        try { shown[r.id] = await revealContact(r); paint(); }
        catch (x) { showAlert(error, errorMessage(x)); }
      }) }, `Show ${other}'s number`));
    }
  }
  return el;
}

function paint() {
  for (const [key, incoming] of [["incoming", true], ["outgoing", false]]) {
    const rows = data[key];
    if (!rows) { mount($(`#${key}`), loader()); continue; }
    mount($(`#${key}`), rows.length ? rows.map((r) => card(r, incoming))
      : incoming ? emptyState("No requests yet", "When someone asks to contact you, it appears here.")
        : emptyState("You have not sent any requests", "Search for a donor on the Find blood page."));
  }
}


paint();

for (const [key, field] of [
  ["incoming", "donorId"],
  ["outgoing", "requesterId"]
]) {
  watchContactRequests(
    field,
    user.uid,
    (rows) => {
      data[key] = rows;
      paint();
    },
    (err) => {
      console.error("Contact requests error:", err);

      showAlert(
        error,
        `Could not load requests: ${err.code || err.message}`
      );

      data[key] = [];
      paint();
    }
  );
}
