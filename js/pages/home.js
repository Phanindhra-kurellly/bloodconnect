import { initPage } from "../main.js";
import { $, h, mount } from "../ui.js";

const { user } = await initPage();
if (user) {
  mount($("#hero-actions"),
    h("a", { href: "find-donors.html", class: "btn btn-primary" }, "Find a donor"),
    h("a", { href: "donor-registration.html", class: "btn btn-outline" }, "Become a donor"));
}
