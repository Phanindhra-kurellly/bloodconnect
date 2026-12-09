import { initPage } from "../main.js";
import { getProfile } from "../database.js";
import { getDonorProfile, saveDonorProfile, withdrawConsent } from "../donors.js";
import { locationPicker } from "../map.js";
import { $, busy, showAlert, options, locationFields, loader } from "../ui.js";
import { titleCase, cleanText, normalizeDistrict, errorMessage } from "../utils.js";
import { BLOOD_GROUPS } from "../constants.js";
import { DISTRICTS } from "../locations.js";

const { user } = await initPage({ access: "user" });
const form = $("#form"), error = $("#error"), message = $("#message");
options($("#bg"), BLOOD_GROUPS, { placeholder: "Select" });
const place = locationFields($("#location"));
const picker = locationPicker($("#picker"));
const mapBox = $("#map-visible");
const toggleMap = () => { $("#picker").hidden = !mapBox.checked; if (mapBox.checked) picker.show(); };
mapBox.addEventListener("change", toggleMap);

let existing = null;
let profile = null;

function paint() {
  $("#heading").textContent = existing ? "Your donor profile" : "Become a donor";
  $("#save").textContent = existing ? "Save changes" : "Register as donor";
  const listed = existing && existing.consent && !existing.suspended;
  $("#listed").textContent = listed ? "You are listed. People can send you contact requests." : "Not listed in search right now.";
  showAlert($("#suspended"), existing?.suspended ? "A moderator has hidden your listing. Contact support if you think this is a mistake." : "", "warn");
  $("#withdraw").hidden = !existing?.consent;
}

form.hidden = true;
const wait = loader();
form.before(wait);
try {
  [existing, profile] = await Promise.all([getDonorProfile(user.uid), getProfile(user.uid)]);
  if (existing) {
    $("#dn").value = existing.displayName;
    $("#bg").value = existing.bloodGroup;
    place.set(existing);
    $("#available").checked = existing.available;
    $("#accepting").checked = existing.acceptingRequests;
    $("#consent").checked = existing.consent;
    mapBox.checked = !!existing.mapVisible;
    if (existing.mapVisible) picker.set({ lat: existing.lat, lng: existing.lng });
  } else {
    $("#dn").value = (user.displayName || "").split(" ")[0];
  }
} catch {
  showAlert(error, "Could not load your donor profile.");
}
wait.remove();
form.hidden = false;
toggleMap();
paint();

form.addEventListener("submit", (e) => {
  e.preventDefault();
  showAlert(error, ""); showAlert(message, "");
  const loc = place.get();
  const name = cleanText($("#dn").value);
  if (!$("#bg").value) return showAlert(error, "Choose your blood group.");
  if (!$("#consent").checked) return showAlert(error, "Please tick the consent box to be listed as a donor.");
  if (!profile?.fullName) return showAlert(error, "Finish your profile (mobile number) first, then come back.");
  if (name.length < 2) return showAlert(error, "Enter the name to show (at least 2 characters).");
  if (mapBox.checked && !picker.get()) return showAlert(error, "Choose a point on the map, or untick the map option.");

  const data = {
    uid: user.uid,
    displayName: name,
    bloodGroup: $("#bg").value,
    state: loc.state,
    district: normalizeDistrict(loc.state, loc.district, DISTRICTS),
    city: titleCase(loc.city),
    locality: titleCase(loc.locality),
    available: $("#available").checked,
    acceptingRequests: $("#accepting").checked,
    consent: true,
    suspended: existing?.suspended ?? false,
    mapVisible: mapBox.checked,
    ...(mapBox.checked ? picker.get() : {}),
  };
  busy($("#save"), "Saving…", async () => {
    try {
      await saveDonorProfile(data);
      existing = data;
      showAlert(message, "Saved. You are listed as a donor.", "ok");
    } catch (err) {
      showAlert(error, err.code === "permission-denied" ? "Could not save. Check the fields and try again." : errorMessage(err));
    }
  }).then(paint);
});

$("#withdraw").addEventListener("click", async () => {
  if (!window.confirm("Withdraw consent? You will disappear from search and stop getting requests.")) return;
  showAlert(error, ""); showAlert(message, "");
  try {
    await withdrawConsent(user.uid);
    existing = { ...existing, consent: false, mapVisible: false };
    $("#consent").checked = false;
    mapBox.checked = false;
    toggleMap();
    paint();
    showAlert(message, "Consent withdrawn. You are no longer listed.", "ok");
  } catch { showAlert(error, "Could not update. Try again."); }
});
