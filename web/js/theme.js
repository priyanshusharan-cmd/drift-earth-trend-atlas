// Runs before the first paint so the saved theme never flashes.
(() => {
  const root = document.documentElement, dark = matchMedia("(prefers-color-scheme: dark)");
  let saved = null;
  try { saved = localStorage.getItem("drift-theme"); } catch { /* storage unavailable */ }
  const apply = () => { root.dataset.theme = saved || (dark.matches ? "dark" : "light"); };
  root.classList.add("js");
  apply();
  dark.addEventListener("change", () => { apply(); dispatchEvent(new Event("themechange")); });
  globalThis.toggleTheme = () => {
    saved = root.dataset.theme === "dark" ? "light" : "dark";
    try { localStorage.setItem("drift-theme", saved); } catch { /* storage unavailable */ }
    apply();
    dispatchEvent(new Event("themechange"));
  };
})();
// Glide to links inside a page, but only once the page itself has opened in the right place.
addEventListener("load", () => setTimeout(() => document.documentElement.classList.add("settled"), 400));
