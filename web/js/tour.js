// Guided tour: a spotlight that walks a first-time visitor through the atlas.

import { calm } from "./site.js";

const STEPS = [
  { sel: "#controls", title: "Ask a question", text: "Choose a variable, a season and any run of years. Every change recomputes the trend of every tile in your browser." },
  { sel: ".ask", title: "Read the answer", text: "This is written from the live result: the global trend, how much of Earth changed robustly, and where change is strongest." },
  { sel: ".map-figure", title: "Explore the map", text: "Each tile shows its trend per decade. Tiles whose trend could be chance fade. Click a tile to read it, or drag to outline a region." },
  { sel: "#place", title: "Inspect a place", text: "Search for a place, then read its record, the fitted trend with its 95% range, the largest shift and the full statistics. You can download any series as CSV." },
  { sel: ".timeline-wrap", title: "Choose the period", text: "Drag the window over the global record to pick the years you want to test." },
  { sel: "#patterns", title: "Compare regions", text: "A variable can rise in one region and fall in another. This list and the latitude chart show both." },
  { sel: "#stripes", title: "See every year", text: "The whole record at a glance, coloured by how far each year sat from the average." },
  { sel: "#explain", title: "Check the method", text: "Four steps show how the atlas decides whether a change is real, using the place you selected. The Field guide explains every term." },
  { sel: "#case-rows", title: "Open a case file", text: "Six guided questions, from Arctic warming to India’s monsoon. Each one opens the live analysis." },
];

let i = 0, root, hole, card, before;

function place() {
  const el = document.querySelector(STEPS[i].sel);
  if (!el) return next();
  const r = el.getBoundingClientRect();
  const pad = 10;
  Object.assign(hole.style, {
    left: `${r.left - pad}px`, top: `${r.top - pad}px`,
    width: `${r.width + pad * 2}px`, height: `${Math.min(r.height + pad * 2, innerHeight - 20)}px`,
  });
  const below = r.bottom + 220 < innerHeight;
  const top = below ? r.bottom + 18 : Math.max(16, r.top - 18 - card.offsetHeight);
  const left = Math.min(Math.max(16, r.left), innerWidth - card.offsetWidth - 16);
  Object.assign(card.style, { top: `${Math.max(16, Math.min(top, innerHeight - card.offsetHeight - 16))}px`, left: `${left}px` });
}

function show() {
  const s = STEPS[i];
  card.querySelector(".tour-count").textContent = `Step ${i + 1} of ${STEPS.length}`;
  card.querySelector("h2").textContent = s.title;
  card.querySelector("p").textContent = s.text;
  card.querySelector(".tour-back").disabled = i === 0;
  card.querySelector(".tour-next").textContent = i === STEPS.length - 1 ? "Finish" : "Next";
  const el = document.querySelector(s.sel);
  el?.scrollIntoView({ behavior: calm.matches ? "auto" : "smooth", block: el.offsetHeight > innerHeight * 0.7 ? "start" : "center" });
  root.classList.remove("settled");
  clearTimeout(show.t);
  show.t = setTimeout(() => { place(); root.classList.add("settled"); }, 650);
}

function next() { if (i < STEPS.length - 1) { i++; show(); } else end(); }
function back() { if (i > 0) { i--; show(); } }

function end() {
  root?.classList.remove("on");
  removeEventListener("resize", place);
  removeEventListener("scroll", place);
  removeEventListener("keydown", keys);
  const old = root;
  setTimeout(() => old?.remove(), 300);
  root = null;
  before?.focus({ preventScroll: true });
}

function keys(e) {
  if (e.key === "Escape") end();
  if (e.key === "ArrowRight") next();
  if (e.key === "ArrowLeft") back();
  if (e.key === "Tab") {
    // Keep the focus inside the card while it is open.
    const list = [...card.querySelectorAll("button:not(:disabled)")], at = list.indexOf(document.activeElement);
    e.preventDefault();
    list[(at + (e.shiftKey ? -1 : 1) + list.length) % list.length].focus();
  }
}

export function startTour() {
  if (root) return;
  i = 0;
  before = document.activeElement;
  root = document.createElement("div");
  root.className = "tour";
  root.innerHTML = `
    <div class="tour-hole"></div>
    <div class="tour-card" role="dialog" aria-modal="true" aria-label="Guided tour">
      <span class="tour-count"></span>
      <h2></h2><p aria-live="polite"></p>
      <div class="tour-foot">
        <button type="button" class="btn small tour-next">Next</button><button type="button" class="btn quiet small tour-back">Back</button>
        <button type="button" class="btn quiet small tour-x">Close</button></div>
    </div>`;
  document.body.append(root);
  hole = root.querySelector(".tour-hole");
  card = root.querySelector(".tour-card");
  root.querySelector(".tour-next").addEventListener("click", next);
  root.querySelector(".tour-back").addEventListener("click", back);
  root.querySelector(".tour-x").addEventListener("click", end);
  addEventListener("resize", place);
  addEventListener("scroll", place, { passive: true });
  addEventListener("keydown", keys);
  requestAnimationFrame(() => root.classList.add("on"));
  show();
  card.querySelector(".tour-next").focus();
}

document.querySelectorAll("[data-tour]").forEach((b) => b.addEventListener("click", startTour));
if (new URLSearchParams(location.search).has("tour")) setTimeout(startTour, 2500);
