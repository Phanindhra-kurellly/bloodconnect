import { initPage } from "../main.js";
import * as api from "../admin.js";
import { $, h, mount, loader, emptyState, statusBadge, showAlert, busy, options } from "../ui.js";
import { errorMessage } from "../utils.js";

await initPage({ access: "admin" });
const panel = $("#panel");
let run = 0;

const when = (ts) => (ts?.toDate ? ts.toDate() : null);
const errorBox = () => h("p", { hidden: true });
const code = (t) => h("code", {}, t);

async function overview(root, error, alive) {
  const d = await api.overview();
  if (!alive()) return;
  const stats = [["Registered users", d.users], ["Donors listed", d.donors], ["Active requests", d.activeRequests],
    ["Completed requests", d.completedRequests], ["Open reports", d.openReports]];
  mount(root,
    h("div", { class: "stats" }, stats.map(([k, v]) =>
      h("div", { class: "card" }, h("p", { class: "stat" }, String(v ?? "–")), h("p", { class: "sub" }, k)))),
    h("section", { class: "mt-6" },
      h("h2", { class: "strong" }, "Suspicious activity"),
      !d.flaggedUsers.length && !d.atLimit.length && h("p", { class: "sub mt-2" }, "Nothing flagged."),
      d.flaggedUsers.map((u) => h("p", { class: "small mt-2" }, "User ", code(u.uid), ` has ${u.reports} open reports.`)),
      d.atLimit.map((e) => h("p", { class: "small mt-2" }, `${when(e.at)?.toLocaleString() ?? ""} · `, code(e.uid), ` reached the limit for ${e.what}.`))));
}

async function users(root, error, alive) {
  const list = h("div", { class: "stack-sm" });
  const more = h("button", { type: "button", class: "btn btn-outline block mt-3", hidden: true }, "Load more");
  let cursor = null;
  const card = (u) => {
    const state = h("p", { class: "hint" });
    const button = !u.admin && h("button", { type: "button", class: "btn btn-outline btn-sm" });
    const paint = () => {
      state.textContent = `${u.emailVerified ? "Verified" : "Unverified"} · ${u.disabled ? "Disabled" : "Active"}`;
      if (button) button.textContent = u.disabled ? "Enable" : "Disable";
    };
    paint();
    if (button) button.addEventListener("click", async () => {
      if (!window.confirm(`${u.disabled ? "Enable" : "Disable"} ${u.email}?`)) return;
      showAlert(error, "");
      button.disabled = true;
      try { await api.setUserDisabled(u.uid, !u.disabled); u.disabled = !u.disabled; }
      catch (e) { showAlert(error, errorMessage(e)); }
      button.disabled = false;
      paint();
    });
    return h("div", { class: "card split" },
      h("div", { class: "min0" },
        h("p", { class: "truncate strong" }, `${u.fullName || "(no name)"}${u.admin ? " · admin" : ""}`),
        h("p", { class: "truncate sub" }, u.email || ""), state),
      button);
  };
  async function load() {
    const r = await api.listUsers(cursor);
    if (!alive()) return;
    list.append(...r.users.map(card));
    cursor = r.cursor;
    more.hidden = !cursor;
  }
  more.addEventListener("click", () => busy(more, "Loading…", () => load().catch((e) => showAlert(error, errorMessage(e)))));
  await load();
  if (!alive()) return;
  mount(root, h("p", { class: "hint mb-3" }, "Disable stops a user from using the site. To also block their login, disable them in the Firebase console under Authentication."),
    list.children.length ? list : emptyState("No users yet"), more);
}

// A status dropdown with a list underneath.
function filtered(statuses, label, fetchRows, card, root, error, alive) {
  const select = h("select", { "aria-label": "Status", class: "input narrow" });
  options(select, statuses);
  const list = h("div", { class: "stack-sm mt-3" });
  let latest = 0;
  async function load() {
    const mine = ++latest;
    mount(list, loader());
    try {
      const rows = await fetchRows(select.value);
      if (mine !== latest || !alive()) return;
      mount(list, rows.length ? rows.map((r) => card(r, load)) : emptyState(`No ${label} with this status`));
        } catch (e) {
      console.error("BLOODCONNECT REQUESTS ERROR:", e);
      console.error("ERROR CODE:", e.code);
      console.error("ERROR MESSAGE:", e.message);

      mount(list);
      showAlert(error, errorMessage(e));
    }
  }
  select.addEventListener("change", () => { showAlert(error, ""); load(); });
  mount(root, select, list);
  return load();
}

const act = (error, reload, fn) => async () => {
  showAlert(error, "");
  try { await fn(); await reload(); } catch (e) { showAlert(error, errorMessage(e)); }
};

const requests = (root, error, alive) => filtered(["active", "fulfilled", "cancelled", "expired"], "requests", api.listRequests,
  (r, reload) => h("div", { class: "card" },
    h("div", { class: "split" }, h("b", {}, `${r.bloodGroup} at ${r.hospitalName}`), statusBadge(r.status)),
    h("p", { class: "sub" }, `${r.city}, ${r.district} · by ${r.requesterName} (`, code(r.requesterId), ")"),
    r.note && h("p", { class: "small mt-1" }, r.note),
    r.status === "active" && h("button", { type: "button", class: "btn btn-outline btn-sm mt-2",
      onclick: () => window.confirm("Close this request?") && act(error, reload, () => api.moderateRequest(r))() }, "Close request")),
  root, error, alive);

const reports = (root, error, alive) => filtered(["open", "resolved", "dismissed"], "reports", api.listReports,
  (r, reload) => h("div", { class: "card" },
    h("p", {}, h("b", {}, r.reason), " · reported user ", code(r.reportedUserId)),
    r.details && h("p", { class: "small mt-1" }, r.details),
    h("p", { class: "hint" }, "by ", code(r.reporterId), ` · ${when(r.createdAt)?.toLocaleDateString() ?? ""}`),
    r.status === "open" && h("div", { class: "row wrap mt-2" },
      h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: act(error, reload, () => api.resolveReport(r, "suspend")) }, "Hide donor listing"),
      h("button", { type: "button", class: "btn btn-outline btn-sm", onclick: act(error, reload, () => api.resolveReport(r, "dismiss")) }, "Dismiss"))),
  root, error, alive);

const TABS = { Overview: overview, Users: users, Requests: requests, Reports: reports };

async function show(name) {
  const mine = ++run;
  const alive = () => mine === run;
  document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === name)));
  const error = errorBox();
  const root = h("div", {}, loader());
  mount(panel, error, root);
    try {
    await TABS[name](root, error, alive);
  } catch (e) {
    console.error("BLOODCONNECT ADMIN ERROR:", e);
    console.error("ERROR CODE:", e.code);
    console.error("ERROR MESSAGE:", e.message);

    if (alive()) {
      mount(root);
      showAlert(error, errorMessage(e));
    }
  }
}
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => show(b.dataset.tab)));
show("Overview");
