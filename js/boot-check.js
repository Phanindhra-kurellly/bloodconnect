// Plain script: tells the visitor if the app modules could not load (offline or blocked).
setTimeout(function () {
  if (window.__bcBooted) return;
  var p = document.createElement("div");
  p.className = "banner";
  p.setAttribute("role", "alert");
  p.textContent = "BloodConnect could not load. Check your internet connection, then reload the page.";
  document.body.prepend(p);
}, 12000);
