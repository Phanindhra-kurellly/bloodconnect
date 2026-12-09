import { initPage } from "../main.js";
import { refreshVerification } from "../auth.js";
import { createBloodRequest } from "../blood-requests.js";
import { locationPicker } from "../map.js";
import { $, h, busy, showAlert, options, locationFields } from "../ui.js";
import { todayIST, errorMessage } from "../utils.js";
import { BLOOD_GROUPS, URGENCY } from "../constants.js";

const { user } = await initPage({ access: "user" });
const error = $("#error"), date = $("#rd"), addMap = $("#add-map");
options($("#bg"), BLOOD_GROUPS, { placeholder: "Select" });
options($("#ur"), URGENCY, { selected: "urgent" });
const place = locationFields($("#location"), { showLocality: false });
date.min = todayIST();
date.max = todayIST(60);
date.value = todayIST();
const picker = locationPicker($("#picker"));
addMap.addEventListener("change", () => { $("#picker").hidden = !addMap.checked; if (addMap.checked) picker.show(); });

if (!user.emailVerified) {
  const note = $("#verify");
  showAlert(note, ["Verify your email before posting. Open the link we emailed you, then ",
    h("button", { type: "button", class: "link-strong inline", onclick: async () => {
      if (await refreshVerification().catch(() => false)) note.hidden = true;
    } }, "tap here"), "."], "warn");
  note.classList.add("mt-3");
}

$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  showAlert(error, "");
  if (addMap.checked && !picker.get()) return showAlert(error, "Choose a point on the map, or untick the map option.");
  busy($("#form button[type=submit]"), "Posting…", async () => {
    try {
      const loc = place.get();
      await createBloodRequest({
        bloodGroup: $("#bg").value, hospitalName: $("#hn").value, state: loc.state, district: loc.district,
        city: loc.city, requiredDate: date.value, urgency: $("#ur").value, note: $("#nt").value,
      }, addMap.checked ? picker.get() : null);
      location.href = "blood-requests.html";
    } catch (err) { showAlert(error, errorMessage(err)); }
  });
});
