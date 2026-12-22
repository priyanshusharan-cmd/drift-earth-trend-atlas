// Seven slides, one at a time: arrow keys, buttons, swipes or #n in the address.
const deck = document.querySelector(".deck"), slides = [...document.querySelectorAll(".slide")];
const prev = document.getElementById("prev"), next = document.getElementById("next"), count = document.getElementById("count");
let at = -1;

function go(n, write = true) {
  n = Math.max(0, Math.min(slides.length - 1, n));
  if (n === at) return;
  deck.dataset.way = n < at ? "back" : "on";
  at = n;
  slides.forEach((s, i) => { s.classList.toggle("on", i === n); s.inert = i !== n; });
  document.documentElement.dataset.ground = slides[n].dataset.ground;
  count.textContent = `${n + 1} of ${slides.length}`;
  prev.disabled = n === 0;
  next.disabled = n === slides.length - 1;
  if (write) history.replaceState(null, "", `#${n + 1}`);
}
const fromHash = () => (parseInt(location.hash.slice(1), 10) || 1) - 1;

next.addEventListener("click", () => go(at + 1));
prev.addEventListener("click", () => go(at - 1));
addEventListener("hashchange", () => go(fromHash(), false));
addEventListener("keydown", (e) => {
  if (e.metaKey || e.ctrlKey || e.altKey) return;
  const typing = e.target.closest("a, button");
  if (["ArrowRight", "ArrowDown", "PageDown"].includes(e.key) || (e.key === " " && !typing)) { e.preventDefault(); go(at + 1); }
  if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) { e.preventDefault(); go(at - 1); }
  if (e.key === "Home") go(0);
  if (e.key === "End") go(slides.length - 1);
});
let x0 = 0, y0 = 0;
deck.addEventListener("touchstart", (e) => { [x0, y0] = [e.touches[0].clientX, e.touches[0].clientY]; }, { passive: true });
deck.addEventListener("touchend", (e) => {
  const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.5) go(at + (dx < 0 ? 1 : -1));
});
go(fromHash(), false);
