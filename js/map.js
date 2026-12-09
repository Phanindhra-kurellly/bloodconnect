// Leaflet + OpenStreetMap helpers. Leaflet is bundled in assets/vendor (window.L).
import { TILE_URL, TILE_ATTRIBUTION, DEFAULT_CENTER, DEFAULT_ZOOM, MAX_ZOOM } from "./map-config.js";
import { h, mount } from "./ui.js";
import { coarse, UserError } from "./utils.js";

const L = () => window.L;

export function createMap(el, { center = DEFAULT_CENTER, zoom = DEFAULT_ZOOM } = {}) {
  if (!L()) {
    el.classList.add("map-failed");
    mount(el, h("p", { role: "alert" }, "The map could not be loaded. You can still use the list and forms on this page."));
    return null;
  }
  const map = L().map(el, { center, zoom, maxZoom: MAX_ZOOM, zoomControl: true, scrollWheelZoom: false });
  const tiles = L().tileLayer(TILE_URL, {
    maxZoom: MAX_ZOOM, attribution: TILE_ATTRIBUTION,
    referrerPolicy: "strict-origin-when-cross-origin", // required by the OSM tile policy
  }).addTo(map);
  let warned = false;
  tiles.on("tileerror", () => {
    if (warned) return;
    warned = true;
    el.before(h("p", { class: "alert alert-warn", role: "status" },
      "Some map images could not be loaded. Check your connection; the list below still works."));
  });
  map.on("focus", () => map.scrollWheelZoom.enable());
  map.on("blur", () => map.scrollWheelZoom.disable());
  return map;
}

// kind: donor (red circle) | request (amber square) | you (blue dot)
export function pin(kind, text) {
  return L().divIcon({
    className: "pin-wrap",
    html: h("span", { class: `pin pin-${kind}` }, text || ""),
    iconSize: [38, 38], iconAnchor: [19, 19], popupAnchor: [0, -18],
  });
}

// Asks the browser for the current position. Call only from a button press.
export const currentPosition = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) return reject(new UserError("This browser cannot share a location. Use the list filters instead."));
  navigator.geolocation.getCurrentPosition(
    (p) => resolve({ lat: coarse(p.coords.latitude), lng: coarse(p.coords.longitude) }),
    (e) => reject(new UserError(e.code === 1
      ? "Location permission was not given. You can still search by state, district and city."
      : "Your location could not be found. You can still search by state, district and city.")),
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 600000 });
});

/** A small map where the user taps to choose an APPROXIMATE position. */
export function locationPicker(container, { initial = null } = {}) {
  let value = initial;
  let map = null;
  let marker = null;
  const mapEl = h("div", { class: "map map-small", "aria-label": "Choose an approximate location on the map" });
  const status = h("p", { class: "hint", role: "status" });
  const use = h("button", { type: "button", class: "btn btn-outline btn-sm" }, "Use my current location");
  const clear = h("button", { type: "button", class: "link-muted" }, "Clear");

  function draw(pan) {
    status.textContent = value
      ? `Approximate point saved: ${value.lat.toFixed(2)}, ${value.lng.toFixed(2)} (about 1 km accuracy).`
      : "Tap the map near your area, or use your current location. Only an approximate point (about 1 km) is saved.";
    clear.hidden = !value;
    if (!map) return;
    marker?.remove();
    marker = null;
    if (!value) return;
    marker = L().circle([value.lat, value.lng], { radius: 700, color: "#c81e1e", fillOpacity: 0.25 }).addTo(map);
    if (pan) map.setView([value.lat, value.lng], 13);
  }
  use.addEventListener("click", async () => {
    use.disabled = true;
    status.textContent = "Waiting for permission…";
    try { value = await currentPosition(); draw(true); }
    catch (e) { draw(); status.textContent = e.message; }
    use.disabled = false;
  });
  clear.addEventListener("click", () => { value = null; draw(); });
  mount(container, mapEl, h("div", { class: "actions" }, use, clear), status);

  return {
    // Create the map only when it becomes visible (also avoids needless tile requests).
    show() {
      if (map) return map.invalidateSize();
      map = createMap(mapEl, value ? { center: [value.lat, value.lng], zoom: 13 } : {});
      map?.on("click", (e) => { value = { lat: coarse(e.latlng.lat), lng: coarse(e.latlng.wrap().lng) }; draw(); });
      draw();
    },
    get: () => value,
    set(v) { value = v; draw(true); },
  };
}
