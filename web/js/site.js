// Behaviour shared by every page: menu, theme, reading progress, arrivals.

const root = document.documentElement;
export const calm = matchMedia("(prefers-reduced-motion: reduce)");

document.querySelector(".theme-toggle")?.addEventListener("click", () => globalThis.toggleTheme());

const menuBtn = document.querySelector(".menu-btn");
const menu = document.getElementById("menu");
function setMenu(open) {
  root.classList.toggle("menu-open", open);
  menuBtn.setAttribute("aria-expanded", String(open));
  menuBtn.textContent = open ? "Close" : "Menu";
  for (const el of document.querySelectorAll("main, .foot")) el.inert = open;
}
if (menuBtn && menu) {
  menuBtn.addEventListener("click", () => setMenu(!root.classList.contains("menu-open")));
  menu.addEventListener("click", (e) => { if (e.target.closest("a")) setMenu(false); });
  addEventListener("keydown", (e) => { if (e.key === "Escape" && root.classList.contains("menu-open")) { setMenu(false); menuBtn.focus(); } });
  matchMedia("(min-width: 821px)").addEventListener("change", (e) => { if (e.matches) setMenu(false); });
}

const thread = document.querySelector(".thread");
if (thread) {
  let queued = false;
  const update = () => {
    queued = false;
    const max = root.scrollHeight - innerHeight;
    thread.style.setProperty("--read", max > 0 ? Math.min(1, scrollY / max).toFixed(4) : 0);
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  update();
}

const io = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
}, { rootMargin: "0px 0px -8% 0px" });
document.querySelectorAll(".rise, .foot").forEach((el) => io.observe(el));
