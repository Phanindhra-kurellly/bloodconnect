import { initPage } from "../main.js";
import { register, authErrorMessage } from "../auth.js";
import { saveProfile } from "../database.js";
import { $, busy, showAlert } from "../ui.js";
import { cleanText } from "../utils.js";

initPage();
$("#form").addEventListener("submit", (e) => {
  e.preventDefault();
  const error = $("#error");
  showAlert(error, "");
  const name = cleanText($("#name").value);
  const password = $("#password").value;
  if (name.length < 2 || name.length > 60) return showAlert(error, "Enter your full name (2 to 60 characters).");
  if (password.length < 8) return showAlert(error, authErrorMessage({ code: "auth/weak-password" }));
  if (!$("#agree").checked) return showAlert(error, "Please confirm you accept the terms to continue.");

  busy($("#form button"), "Creating account…", async () => {
    try { await register(name, $("#email").value.trim(), password); }
    catch (err) { return showAlert(error, authErrorMessage(err)); }
    try {
      await saveProfile({ fullName: name, phone: $("#phone").value });
      location.replace("profile.html");
    } catch {
      // Account exists but the profile was rejected (for example a bad phone number).
      location.replace("profile.html?notice=finish");
    }
  });
});
