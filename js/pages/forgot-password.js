import { initPage } from "../main.js";
import { resetPassword, authErrorMessage } from "../auth.js";
import { $, busy, showAlert } from "../ui.js";

initPage();
$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  showAlert($("#error"), "");
  const email = $("#email").value.trim();
  const done = () => { $("#sent-email").textContent = email; $("#form").hidden = true; $("#sent").hidden = false; };
  busy($("#form button"), "Sending…", async () => {
    try { await resetPassword(email); done(); }
    catch (err) {
      // Don't reveal whether an email is registered.
      if (err?.code === "auth/user-not-found") done();
      else showAlert($("#error"), authErrorMessage(err));
    }
  });
});
