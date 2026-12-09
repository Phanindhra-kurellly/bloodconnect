// Donor map, nearby discovery and blood request map.
import { initPage } from "../main.js";
import { db, collection, query, where, orderBy, limit, startAfter, getDocs } from "../firebase.js";
import { listedFilters, donorCard, openRequestDialog } from "../donors.js";
import { openRequests } from "../blood-requests.js";
import { createMap, pin, currentPosition } from "../map.js";
import { RADIUS_OPTIONS_KM } from "../map-config.js";
import { $, h, mount, options, locationFields, loader, emptyState, showAlert, busy } from "../ui.js";
import { titleCase, normalizeDistrict, distanceKm, fmtDate, errorMessage } from "../utils.js";
import { BLOOD_GROUPS } from "../constants.js";
import { DISTRICTS } from "../locations.js";

const { user } = await initPage({ access: "user" });
const error = $("#error"), results = $("#results"), summary = $("#summary");
options($("#mbg"), BLOOD_GROUPS, { placeholder: "All groups" });
options($("#radius"), RADIUS_OPTIONS_KM.map((k) => ({ value: String(k), label: `Within ${k} km` })), { selected: "10" });
const place = locationFields($("#location"), { anyState: true, cityRequired: false, showLocality: false });

const map = createMap($("#map"));
const layer = map && window.L.layerGroup().addTo(map);
let here = null; // the viewer's rounded position, memory only
let run = 0;

function filters() {
  const loc = place.get();
  return {
    bloodGroup: $("#mbg").value,
    state: loc.state,
    district: loc.district ? normalizeDistrict(loc.state, loc.district, DISTRICTS) : "",
    city: titleCase(loc.city),
  };
}
const inArea = (x, f) =>
  (!f.state || x.state === f.state) && (!f.district || x.district === f.district) && (!f.city || x.city === f.city);

async function loadDonors(f, radius) {
  const base = [...listedFilters(), where("mapVisible", "==", true)];
  if (f.bloodGroup) base.push(where("bloodGroup", "==", f.bloodGroup));
  let rows = [], capped = false;
  if (here) {
    // Query a band of latitude around the viewer, then measure exact distance here.
    const d = radius / 111;
    const c = [...base, where("lat", ">=", here.lat - d), where("lat", "<=", here.lat + d), orderBy("lat")];
    let cursor = null;
    for (let page = 0; page < 4; page++) {
      const snap = await getDocs(query(collection(db, "donorProfiles"), ...c, ...(cursor ? [startAfter(cursor)] : []), limit(50)));
      rows.push(...snap.docs.map((x) => x.data()));
      cursor = snap.docs[snap.docs.length - 1];
      capped = snap.size === 50;
      if (!capped) break;
    }
    rows = rows.map((x) => ({ ...x, km: distanceKm(here, x) })).filter((x) => x.km <= radius).sort((a, b) => a.km - b.km);
  } else {
    if (f.state) base.push(where("state", "==", f.state));
    if (f.district) base.push(where("district", "==", f.district));
    if (f.city) base.push(where("city", "==", f.city));
    const snap = await getDocs(query(collection(db, "donorProfiles"), ...base, limit(50)));
    rows = snap.docs.map((x) => x.data());
    capped = snap.size === 50;
  }
  return { rows: rows.filter((x) => x.uid !== user.uid), capped };
}

async function loadRequests(f, radius) {
  let rows = await openRequests({ bloodGroup: f.bloodGroup, district: here ? "" : f.district }, 50);
  if (here) {
    return rows.filter((r) => r.lat !== undefined).map((r) => ({ ...r, km: distanceKm(here, r) }))
      .filter((r) => r.km <= radius).sort((a, b) => a.km - b.km);
  }
  return rows.filter((r) => inArea(r, f));
}

const distance = (x) => (x.km === undefined ? "" : x.km < 1.5 ? "about 1 km away" : `about ${Math.round(x.km)} km away`);
const area = (d) => [d.locality, d.city, d.district].filter(Boolean).join(", ");

function donorPopupRow(d) {
  const button = h("button", { type: "button", class: "btn btn-primary btn-sm", onclick: () =>
    openRequestDialog(d, () => button.replaceWith(h("span", { class: "ok-text" }, "Request sent."))) }, "Request contact");
  return h("div", { class: "popup-row" },
    h("p", { class: "strong" }, `${d.bloodGroup} · ${d.displayName}`),
    h("p", {}, area(d)),
    h("p", {}, h("span", { class: "ok-text" }, "Available"), d.km === undefined ? "" : ` · ${distance(d)}`),
    button);
}

const requestPopupRow = (r) => h("div", { class: "popup-row" },
  h("p", { class: "strong" }, `${r.bloodGroup} needed at ${r.hospitalName}`),
  h("p", {}, `${r.city}, ${r.district}`),
  h("p", {}, `By ${fmtDate(r.requiredDate)} · ${r.urgency}${r.km === undefined ? "" : ` · ${distance(r)}`}`));

// Several people can share one rounded point, so markers are grouped per point.
function addMarkers(rows, kind, popupRow, points) {
  const groups = new Map();
  for (const x of rows) {
    if (x.lat === undefined) continue;
    const key = `${x.lat},${x.lng}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(x);
  }
  for (const list of groups.values()) {
    // Requests are nudged slightly so they do not hide a donor at the same point.
    const at = [list[0].lat, list[0].lng + (kind === "request" ? 0.003 : 0)];
    const same = list.every((x) => x.bloodGroup === list[0].bloodGroup);
    const label = same ? list[0].bloodGroup : String(list.length);
    const title = kind === "donor" ? `Donor ${label}` : `Blood request ${label}`;
    window.L.marker(at, { icon: pin(kind, label), title, alt: title })
      .bindPopup(h("div", { class: "popup" }, list.map(popupRow)), { maxHeight: 260, minWidth: 200 })
      .addTo(layer);
    points.push(at);
  }
}

const requestCard = (r) => h("article", { class: "card request-card" },
  h("h3", { class: "strong" }, `${r.bloodGroup} needed at ${r.hospitalName}`),
  h("p", { class: "sub" }, `${r.city}, ${r.district} · needed by ${fmtDate(r.requiredDate)} · ${r.urgency}${r.km === undefined ? "" : ` · ${distance(r)}`}`),
  r.note && h("p", { class: "small mt-2" }, r.note));

async function refresh() {
  const mine = ++run;
  const f = filters();
  const radius = Number($("#radius").value);
  showAlert(error, "");
  summary.textContent = "";
  mount(results, loader("Searching…"));
  layer?.clearLayers();

  const jobs = [
    $("#show-donors").checked ? loadDonors(f, radius) : Promise.resolve({ rows: [], capped: false }),
    $("#show-requests").checked ? loadRequests(f, radius) : Promise.resolve([]),
  ];
  const [d, r] = await Promise.allSettled(jobs);
  if (mine !== run) return;
  const failed = [d, r].find((x) => x.status === "rejected");
  if (failed) {
    showAlert(error, errorMessage(failed.reason));
    console.warn(failed.reason.message); // includes the create-index link if one is missing
  }
  const donors = d.value?.rows ?? [];
  const requests = r.value ?? [];

  if (map) {
    const points = [];
    addMarkers(donors, "donor", donorPopupRow, points);
    addMarkers(requests, "request", requestPopupRow, points);
    if (here) {
      window.L.circle([here.lat, here.lng], { radius: radius * 1000, color: "#1d4ed8", weight: 1, fillOpacity: 0.05 }).addTo(layer);
      window.L.marker([here.lat, here.lng], { icon: pin("you"), title: "Your approximate position", alt: "Your approximate position" }).addTo(layer);
      map.fitBounds(window.L.latLng(here.lat, here.lng).toBounds(radius * 2000));
    } else if (points.length) {
      map.fitBounds(points, { padding: [30, 30], maxZoom: 12 });
    }
  }

  summary.textContent = `${donors.length} donor${donors.length === 1 ? "" : "s"} and ${requests.length} blood request${requests.length === 1 ? "" : "s"} found.` +
    (d.value?.capped ? " More donors exist than are shown; narrow the filters or distance." : "");
  mount(results,
    donors.map((x) => donorCard(x, distance(x))),
    requests.map(requestCard),
    !donors.length && !requests.length && !failed &&
      emptyState("Nothing to show", "Try another blood group or area. Donors who are not on the map can still be found under Find blood."));
}

$("#form").addEventListener("submit", (e) => { e.preventDefault(); busy($("#apply"), "Searching…", refresh); });
$("#radius").addEventListener("change", () => { if (here) refresh(); });
$("#near").addEventListener("click", () => busy($("#near"), "Waiting for permission…", async () => {
  showAlert(error, "");
  try { here = await currentPosition(); }
  catch (e) { return showAlert(error, errorMessage(e), "warn"); }
  $("#near-off").hidden = false;
  await refresh();
}));
$("#near-off").addEventListener("click", () => { here = null; $("#near-off").hidden = true; refresh(); });

place.set({ state: "Telangana" });
refresh();
