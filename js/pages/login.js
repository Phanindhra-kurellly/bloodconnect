import { initPage } from "../main.js";
import { login, authErrorMessage } from "../auth.js";
import { $, busy, showAlert } from "../ui.js";

// Only allow returning to our own pages (prevents open redirects).
const SAFE = /^(index|profile|donor-registration|find-donors|map|contact-requests|request-blood|blood-requests|notifications|admin)\.html(\?tab=requests)?$/;
const next = new URLSearchParams(location.search).get("next") || "";

initPage();
$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  showAlert($("#error"), "");
  busy(e.submitter || $("#form button"), "Logging in…", async () => {
    try {
      await login($("#email").value.trim(), $("#password").value);
      location.replace(SAFE.test(next) ? next : "index.html");
    } catch (err) { showAlert($("#error"), authErrorMessage(err)); }
  });
});
