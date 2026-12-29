import { initPage } from "../main.js";
import { resendVerification, refreshVerification } from "../auth.js";
import { getProfile, getPhone, saveProfile, deleteAccount, syncVerifiedFlag } from "../database.js";
import { $, h, busy, showAlert, openModal } from "../ui.js";
import { errorMessage } from "../utils.js";

const { user } = await initPage({ access: "user" });
const error = $("#error");
const message = $("#message");

$("#email").value = user.email;
$("#name").value = user.displayName || "";
$("#verify").hidden = user.emailVerified;
if (new URLSearchParams(location.search).get("notice") === "finish") {
  showAlert(message, "Your account is created. Add a valid mobile number to finish your profile.", "ok");
}

try {
  const [profile, phone] = await Promise.all([getProfile(user.uid), getPhone(user.uid)]);
  if (profile?.deleted) showAlert(error, "Deleting this account did not finish. Use Delete account below to complete it.");
  if (profile?.fullName) $("#name").value = profile.fullName;
  $("#phone").value = phone;
  if (user.emailVerified) syncVerifiedFlag().catch(() => {});
} catch {
  showAlert(error, "Could not load your mobile number. Reload to try again.");
}

$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  showAlert(error, ""); showAlert(message, "");
  busy($("#form button"), "Saving…", async () => {
    try {
      await saveProfile({ fullName: $("#name").value, phone: $("#phone").value });
      showAlert(message, "Profile saved.", "ok");
    } catch (err) { showAlert(error, errorMessage(err)); }
  });
});

$("#resend-btn").addEventListener("click", async () => {
  try { await resendVerification(); $("#verify-msg").textContent = "Verification email sent again."; }
  catch { $("#verify-msg").textContent = "Could not send the email. Wait a minute and try again."; }
});
$("#verified-btn").addEventListener("click", async () => {
  try {
    const ok = await refreshVerification();
    if (ok) await syncVerifiedFlag().catch(() => {});
    $("#verify-msg").textContent = ok ? "Email verified. Thank you." : "Not verified yet. Open the link in the email first.";
  } catch { $("#verify-msg").textContent = "Could not check. Try again."; }
});

$("#delete-btn").addEventListener("click", () => openModal("Confirm deletion", () => {
  const password = h("input", { type: "password", required: true, autocomplete: "current-password", "aria-label": "Password", class: "input" });
  const err = h("p", { hidden: true });
  const submit = h("button", { type: "submit", class: "btn btn-primary block" }, "Delete everything");
  return h("form", { class: "stack-sm", onsubmit: (e) => {
    e.preventDefault();
    showAlert(err, "");
    busy(submit, "Deleting…", async () => {
      try { await deleteAccount(password.value); location.replace("index.html"); }
      catch (x) {
        const wrong = ["auth/invalid-credential", "auth/wrong-password"].includes(x?.code);
        showAlert(err, wrong ? "Password is incorrect." : errorMessage(x));
      }
    });
  } }, h("p", { class: "small" }, "Enter your password to permanently delete your account."), password, err, submit);
}));

// Notification status (informational only)
// Background push notifications are not yet available on this site.
// Users can still view their notification history on the Alerts page.
const notifStatus = $("#notif-status");
const notifError = $("#notif-error");

if (notifStatus) {
  notifStatus.textContent = "Background push notifications are not yet available.";
  notifStatus.style.color = "var(--stone-600)";
}
if (notifError) notifError.hidden = true;
