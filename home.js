import { initPage } from "../main.js";
import { getProfile } from "../database.js";
import { $ } from "../ui.js";

const { user } = await initPage();
const name = $("#welcome-title");
const status = $("#account-status");

if (user) {
  let displayName = user.displayName || "there";
  try {
    const profile = await getProfile(user.uid);
    if (profile?.fullName) displayName = profile.fullName.split(/\s+/)[0];
  } catch (error) {
    console.warn("Could not load the profile name:", error);
  }
  name.textContent = displayName;
  status.textContent = user.emailVerified ? "Email verified" : "Verify your email";
} else {
  name.textContent = "Welcome";
  status.textContent = "Sign in to get started";
  const welcome = document.querySelector(".welcome-subtitle");
  welcome.textContent = "Find willing donors or join the community as a donor.";
  const feature = document.querySelector(".find-feature");
  feature.href = "login.html?next=find-donors.html";
  const quick = document.querySelectorAll(".quick-card");
  quick.forEach((link) => { link.href = `login.html?next=${encodeURIComponent(link.getAttribute("href"))}`; });
}
