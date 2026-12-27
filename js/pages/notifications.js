import { initPage } from "../main.js";
import { watchNotifications, markRead, pageForLink, enableDeviceAlerts } from "../notifications.js";
import { $, h, mount, loader, emptyState, showAlert } from "../ui.js";
import { fmtDate } from "../utils.js";

const { user } = await initPage({ access: "user" });
const list = $("#list"), message = $("#message"), markAll = $("#mark-all");
let rows = [];

async function open(n) {
  await markRead(n);
  const target = pageForLink(n.link);
  if (target !== "notifications.html") location.href = target;
}

mount(list, loader());
watchNotifications(user.uid, (next) => {
  rows = next;
  markAll.hidden = !rows.some((n) => !n.read);
  mount(list, rows.length
    ? rows.map((n) => h("button", { type: "button", class: n.read ? "card note" : "card note unread", onclick: () => open(n) },
        h("p", { class: n.read ? "" : "strong" }, n.message),
        h("p", { class: "hint" }, fmtDate(n.createdAt))))
    : emptyState("Nothing new", "Contact requests and updates will show up here."));
}, (error) => {
  console.error("BloodConnect notification loading error:", error);

  showAlert(
    message,
    `Could not load notifications: ${error.code || error.message}`
  );

  mount(list);
});

markAll.addEventListener("click", () => rows.filter((n) => !n.read).forEach(markRead));
$("#enable").addEventListener("click", async () => {
  try { await enableDeviceAlerts(); showAlert(message, "Alerts are on for this device while BloodConnect is open.", "ok"); }
  catch (e) { showAlert(message, e.message || "Could not turn on alerts."); }
});
