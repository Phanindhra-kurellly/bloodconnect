import { initPage } from "../main.js";
import { searchDonors, donorCard } from "../donors.js";
import { openRequests } from "../blood-requests.js";
import { $, h, mount, options, locationFields, loader, emptyState, statusBadge, showAlert, busy } from "../ui.js";
import { titleCase, normalizeDistrict, fmtDate, errorMessage } from "../utils.js";
import { BLOOD_GROUPS } from "../constants.js";
import { DISTRICTS } from "../locations.js";

await initPage({ access: "user" });
const results = $("#results"), error = $("#error"), more = $("#more"), submit = $("#search");
options($("#fbg"), BLOOD_GROUPS, { placeholder: "Select" });
const place = locationFields($("#location"), { cityRequired: false });
let tab = new URLSearchParams(location.search).get("tab") === "requests" ? "requests" : "donors";
let cursor = null;
let query = null;
let run = 0; // ignores answers that arrive after the tab or search changed

function selectTab(next) {
  tab = next;
  run++;
  document.querySelectorAll(".tab").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
  history.replaceState(null, "", tab === "requests" ? "?tab=requests" : location.pathname);
  place.showLocality(tab === "donors");
  submit.textContent = tab === "donors" ? "Search donors" : "Show requests";
  mount(results);
  showAlert(error, "");
  more.hidden = true;
}
document.querySelectorAll(".tab").forEach((b) => b.addEventListener("click", () => selectTab(b.dataset.tab)));
selectTab(tab);

const requestCard = (r) => h("article", { class: "card" },
  h("div", { class: "split" }, h("h3", { class: "strong" }, `${r.bloodGroup} needed at ${r.hospitalName}`), statusBadge(r.status)),
  h("p", { class: "sub" }, `${r.city}, ${r.district} · needed by ${fmtDate(r.requiredDate)} · ${r.urgency}`),
  r.note && h("p", { class: "small mt-2" }, r.note),
  h("p", { class: "hint mt-2" }, "If you match, make sure your donor profile is set to available. Matching donors are alerted automatically."));

async function load(reset) {
  const mine = ++run;
  showAlert(error, "");
  if (reset) { mount(results, loader("Searching…")); more.hidden = true; cursor = null; }
  try {
    let rows, hasMore = false;
    if (tab === "donors") {
      const page = await searchDonors(query, cursor);
      if (mine !== run) return;
      ({ rows } = page);
      cursor = page.cursor;
      hasMore = page.more;
    } else {
      rows = await openRequests(query);
      if (mine !== run) return;
      rows = rows.filter((r) => r.state === query.state);
    }
    if (reset) mount(results);
    results.append(...rows.map((r) => (tab === "donors" ? donorCard(r) : requestCard(r))));
    more.hidden = !hasMore;
    if (!results.children.length && !hasMore) {
      mount(results, tab === "donors"
        ? emptyState("No available donors found", "Try removing the city or area, or search a nearby district. You can also post a blood request.")
        : emptyState("No open requests", "Nothing matches this blood group and district right now."));
    }
  } catch (e) {
    if (mine !== run) return;
    if (reset) mount(results);
    showAlert(error, errorMessage(e));
    if (e.code === "failed-precondition") console.warn("Create the missing Firestore index using this link:", e.message);
  }
}

$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  const loc = place.get();
  const city = titleCase(loc.city);
  query = {
    bloodGroup: $("#fbg").value,
    state: loc.state,
    district: normalizeDistrict(loc.state, loc.district, DISTRICTS),
    city,
    locality: city ? titleCase(loc.locality) : "",
  };
  busy(submit, "Searching…", () => load(true));
});
more.addEventListener("click", () => busy(more, "Loading…", () => load(false)));
