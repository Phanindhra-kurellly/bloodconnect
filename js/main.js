// Shared page shell: header, footer, banners, access guard, unread alerts badge.
import { auth, db, doc, getDoc, collection, query, where, limit, onSnapshot, isConfigured } from "./firebase.js";
import { onUser, sessionReady, logout } from "./auth.js";
import { h, mount, loader, $ } from "./ui.js";
import { showDeviceAlert } from "./notifications.js";

window.__bcBooted = true;

// GitHub Pages cannot send X-Frame-Options, so refuse to run inside a frame.
if (window.top !== window.self) { document.documentElement.hidden = true; throw new Error("Framing is not allowed."); }

const page = location.pathname.split("/").pop() || "index.html";
let isAdminCache = false;
let unread = 0;

async function checkAdmin(user) {
  try {
    const token = await user.getIdTokenResult();
    if (token.claims.admin === true) return true;
    return (await getDoc(doc(db, "admins", user.uid))).exists();
  } catch { return false; }
}

function renderHeader(user) {
  const links = user
    ? [
        ["find-donors.html", "Find blood"],
        ["map.html", "Map"],
        ["request-blood.html", "Request blood"],
        ["contact-requests.html", "Contact requests"],
        ["donor-registration.html", "Donate"],
        ["notifications.html", unread ? `Alerts (${unread})` : "Alerts"],
        ["profile.html", "Profile"],
        ...(isAdminCache ? [["admin.html", "Admin"]] : []),
      ]
    : [["about.html", "About"]];

  const wasOpen = $("#menu")?.classList.contains("open") || false;
  const menu = h("div", { id: "menu", class: wasOpen ? "menu open" : "menu" },
    links.map(([href, label]) =>
      h("a", { href, class: "nav-link", "aria-current": page === href ? "page" : null }, label)),
    user
      ? h("button", { type: "button", class: "btn btn-outline btn-sm", onclick: async () => { await logout(); location.href = "index.html"; } }, "Log out")
      : [h("a", { href: "login.html", class: "btn btn-outline btn-sm" }, "Log in"),
         h("a", { href: "register.html", class: "btn btn-primary btn-sm" }, "Sign up")],
  );
  const toggle = h("button", { type: "button", class: "menu-toggle", "aria-label": "Menu", "aria-expanded": String(wasOpen),
    onclick: () => toggle.setAttribute("aria-expanded", String(menu.classList.toggle("open"))) },
    h("span"), h("span"), h("span"));
  mount($("#site-header"), h("nav", { class: "navbar" }, h("a", { href: "index.html", class: "brand" }, "BloodConnect"), toggle, menu));
}

function renderFooter() {
  mount($("#site-footer"),
    h("nav", { class: "footer-links" },
      h("a", { href: "about.html" }, "About"),
      h("a", { href: "privacy.html" }, "Privacy policy"),
      h("a", { href: "terms.html" }, "Terms")),
    h("p", {}, "BloodConnect is free and is not a blood bank."));
}

const BOTTOM_NAV_PAGES = new Set([
  "index.html","find-donors.html","map.html","request-blood.html","blood-requests.html",
  "contact-requests.html","donor-registration.html","profile.html","notifications.html",
]);

function renderBottomNav(user) {
  if (!user) return;
  if (!BOTTOM_NAV_PAGES.has(page)) return;
  document.querySelectorAll("nav.mobile-tabs").forEach((n) => n.remove());
  const items = [
    ["index.html","⌂","Home"],
    ["find-donors.html","⌕","Find"],
    ["blood-requests.html","＋","Requests"],
    ["notifications.html","♧","Alerts" + (unread ? ` (${unread})` : "")],
    ["profile.html","◎","Profile"],
  ];
  const pageToNavItem = new Map([
    ["index.html", "index.html"],
    ["find-donors.html", "find-donors.html"],
    ["map.html", "find-donors.html"],
    ["request-blood.html", "blood-requests.html"],
    ["blood-requests.html", "blood-requests.html"],
    ["contact-requests.html", "blood-requests.html"],
    ["donor-registration.html", "find-donors.html"],
    ["profile.html", "profile.html"],
    ["notifications.html", "notifications.html"],
  ]);
  const activeHref = pageToNavItem.get(page) || page;
  const isActive = (href) => href === activeHref;
  const nav = h("nav", { class: "mobile-tabs", "aria-label": "Main navigation" },
    ...items.map(([href, icon, label]) =>
      h("a", { href, class: isActive(href) ? "active" : null, "aria-current": isActive(href) ? "page" : null },
        h("span", { "aria-hidden": "true" }, icon),
        h("small", {}, label))));
  document.body.append(nav);
}

function banner(text, id) {
  if (document.getElementById(id)) return;
  document.body.prepend(h("div", { id, class: "banner", role: "status" }, text));
}

let stopUnread = () => {};
function watchSession(user) {
  stopUnread();
  stopUnread = () => {};
  unread = 0;
  if (!user) return;
  let first = true;
  stopUnread = onSnapshot(
    query(collection(db, "notifications"), where("recipientId", "==", user.uid), where("read", "==", false), limit(50)),
    (snap) => {
      unread = snap.size;
      renderHeader(user);
      renderBottomNav(user);
      if (!first) snap.docChanges().filter((c) => c.type === "added").forEach((c) => showDeviceAlert(c.doc.data()));
      first = false;
    },
    () => {});
  getDoc(doc(db, "blocked", user.uid))
    .then((s) => s.exists() && banner("Your account has been disabled by a moderator. You can still delete it from your profile.", "blocked-banner"))
    .catch(() => {});
}

/**
 * access: "public" | "user" | "admin".
 * Resolves with { user, isAdmin } once the page may be shown.
 * This guard is for convenience only; firestore.rules is the real protection.
 */
export async function initPage({ access = "public" } = {}) {
  renderFooter();
  if (!isConfigured) banner("Firebase is not configured. Open js/firebase-config.js and fill in your project values.", "config-banner");
  const content = $("#content");
  const wait = access === "public" ? null : loader();
  if (wait) content.before(wait);

  const user = await sessionReady();
  // The security rules read "email verified" from the login token, which can lag
  // behind the account for up to an hour after the person clicks the email link.
  if (user?.emailVerified) {
    const token = await user.getIdTokenResult().catch(() => null);
    if (token && token.claims.email_verified !== true) await user.getIdToken(true).catch(() => {});
  }
  isAdminCache = user ? await checkAdmin(user) : false;
  renderHeader(user);
  renderBottomNav(user);
  watchSession(user);

  if (access !== "public") {
    if (!user) {
      location.replace(`login.html?next=${encodeURIComponent(page + location.search)}`);
      return new Promise(() => {});
    }
    if (access === "admin" && !isAdminCache) {
      location.replace("index.html");
      return new Promise(() => {});
    }
    wait.remove();
    content.hidden = false;
    // Signed out in another tab: leave the private page.
    onUser((u) => { if (!u || u.uid !== user.uid) location.replace("index.html"); });
  }
  return { user: user ? auth.currentUser : null, isAdmin: isAdminCache };
}
