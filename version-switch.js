// Switch between the two detection versions for side-by-side testing:
//   index.html       = Ethan's detection (current main)
//   index-adin.html  = Adin's detection (before the PR #2 merge)
// Adds a small bar at the top of the page. Switching saves the tuning
// sliders/checkboxes, reloads into the other version, puts the same values
// back (where that version has the same control), and restarts the cameras.
// The Arduino reconnects on its own (both versions auto-connect).
(function () {
  const VERSIONS = [
    { key: "ethan", label: "Ethan's", file: "./" },
    { key: "adin", label: "Adin's", file: "./index-adin.html" },
  ];
  const current = location.pathname.endsWith("index-adin.html") ? "adin" : "ethan";
  const STORE = "yawnVersionSwitch";

  // --- the bar ---
  const bar = document.createElement("div");
  bar.style.cssText = "position:sticky;top:0;z-index:50;display:flex;gap:8px;align-items:center;" +
    "justify-content:center;padding:6px 12px;background:#111a;backdrop-filter:blur(4px);font:600 14px system-ui,sans-serif;color:#eee";
  bar.append("Detection version:");
  for (const v of VERSIONS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = v.label;
    const on = v.key === current;
    b.style.cssText = "font:inherit;padding:4px 12px;border-radius:6px;cursor:pointer;border:2px solid #8cf;" +
      (on ? "background:#8cf;color:#08202e" : "background:transparent;color:#8cf");
    b.setAttribute("aria-pressed", on);
    b.addEventListener("click", () => { if (!on) switchTo(v); });
    bar.append(b);
  }
  document.body.prepend(bar);

  // --- save settings, then go ---
  function switchTo(v) {
    const settings = {};
    document.querySelectorAll("aside input[id], aside select[id]").forEach((el) => {
      if (el.id === "awake") return;
      settings[el.id] = el.type === "checkbox" ? el.checked : el.value;
    });
    const started = !document.getElementById("camGrid")?.hidden;
    try {
      sessionStorage.setItem(STORE, JSON.stringify({ settings, autostart: started }));
    } catch {}
    location.href = v.file;
  }

  // --- on arrival: restore settings and restart cameras ---
  // Runs after the page's own script has set everything up.
  window.addEventListener("DOMContentLoaded", () => {
    let saved = null;
    try {
      saved = JSON.parse(sessionStorage.getItem(STORE));
      sessionStorage.removeItem(STORE);
    } catch {}
    if (!saved) return;
    for (const [id, value] of Object.entries(saved.settings || {})) {
      const el = document.getElementById(id);
      if (!el) continue;                       // this version doesn't have that control
      if (el.type === "checkbox") el.checked = value; else el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    if (saved.autostart) document.getElementById("start")?.click();
  });
})();
