// Small DOM helpers. All user data is inserted as text (never innerHTML), which
// prevents script injection through names, notes or hospital names.
import { STATES, DISTRICTS } from "./locations.js";

export const $ = (sel, root = document) => root.querySelector(sel);

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k in el && typeof v !== "string") el[k] = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  el.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false && c !== ""));
  return el;
}

export const mount = (el, ...children) => el.replaceChildren(...children.flat().filter(Boolean));

// kind: error | ok | warn. Pass an empty message to clear.
export function showAlert(el, message, kind = "error") {
  if (!el) return;
  el.className = `alert alert-${kind}`;
  el.setAttribute("role", kind === "error" ? "alert" : "status");
  mount(el, ...(message ? [message].flat() : []));
  el.hidden = !message;
}
export const alertBox = (message, kind) => { const p = h("p"); showAlert(p, message, kind); return p; };

export const loader = (label = "Loading…") =>
  h("div", { class: "loader", role: "status" }, h("span", { class: "spinner" }), h("span", {}, label));

export const emptyState = (title, text) =>
  h("div", { class: "empty" }, h("p", { class: "strong" }, title), text && h("div", { class: "empty-text" }, text));

export const statusBadge = (status) =>
  h("span", { class: `badge badge-${status}` }, status === "rejected" ? "declined" : status);

// Disables a button and swaps its label while an async action runs.
export async function busy(button, label, fn) {
  const old = button.textContent;
  button.disabled = true;
  if (label) button.textContent = label;
  try { return await fn(); }
  finally { button.disabled = false; button.textContent = old; }
}

export function openModal(title, build) {
  const previous = document.activeElement;
  const close = () => { overlay.remove(); document.removeEventListener("keydown", onKey); previous?.focus?.(); };
  const onKey = (e) => { if (e.key === "Escape") close(); };
  const box = h("div", { class: "modal", role: "dialog", "aria-modal": "true", "aria-label": title },
    h("div", { class: "modal-head" },
      h("h2", { class: "h-lg" }, title),
      h("button", { type: "button", class: "modal-close", "aria-label": "Close", onclick: close }, "×")),
  );
  const overlay = h("div", { class: "overlay", onclick: (e) => { if (e.target === overlay) close(); } }, box);
  box.append(build(close));
  document.body.append(overlay);
  document.addEventListener("keydown", onKey);
  box.querySelector("input, select, textarea, .btn")?.focus();
  return close;
}

export const options = (select, values, { placeholder, selected } = {}) => {
  mount(select,
    ...(placeholder !== undefined ? [h("option", { value: "" }, placeholder)] : []),
    ...values.map((v) => (typeof v === "string" ? h("option", { value: v }, v) : h("option", { value: v.value }, v.label))));
  if (selected !== undefined) select.value = selected;
};

// Fills <div data-location> with State / District / City / Locality fields.
export function locationFields(container, { showLocality = true, cityRequired = true, anyState = false, state = "Telangana" } = {}) {
  const stateSel = h("select", { id: "loc-state", class: "input", required: !anyState });
  options(stateSel, STATES, anyState ? { placeholder: "All states", selected: state } : { selected: state });
  const districtBox = h("div");
  const city = h("input", { id: "loc-city", class: "input", maxlength: "60", minlength: "2", required: cityRequired });
  const locality = h("input", { id: "loc-locality", class: "input", maxlength: "60" });
  let district;
  const field = (id, label, control, hint) =>
    h("div", {}, h("label", { class: "label", for: id }, label), control, hint && h("p", { class: "hint" }, hint));
  function drawDistrict(value = "") {
    const list = DISTRICTS[stateSel.value];
    if (list) {
      district = h("select", { id: "loc-district", class: "input", required: !anyState });
      options(district, list, { placeholder: anyState ? "All districts" : "Select district", selected: value });
    } else {
      district = h("input", { id: "loc-district", class: "input", maxlength: "40", minlength: "2", required: !anyState });
      district.value = value;
    }
    mount(districtBox, h("label", { class: "label", for: "loc-district" }, "District"), district);
  }
  stateSel.addEventListener("change", () => drawDistrict());
  drawDistrict();
  const localityField = field("loc-locality", "Area or locality (optional)", locality, "Never enter your street address.");
  localityField.hidden = !showLocality;
  mount(container,
    field("loc-state", "State", stateSel),
    districtBox,
    field("loc-city", `City or town${cityRequired ? "" : " (optional)"}`, city),
    localityField);
  return {
    get: () => ({ state: stateSel.value, district: district.value.trim(), city: city.value.trim(), locality: locality.value.trim() }),
    set(v) {
      stateSel.value = v.state || state;
      drawDistrict(v.district || "");
      city.value = v.city || "";
      locality.value = v.locality || "";
    },
    showLocality(on) { localityField.hidden = !on; },
  };
}
