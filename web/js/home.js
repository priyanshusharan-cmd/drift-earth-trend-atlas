// The home page story. Scroll position is the only clock: it gives a number
// from 0 (first scene) to 5 (last), and everything on the stage is drawn from
// that number. See docs/design.md.

import { createPace } from "./story/pace.js";
import { calm } from "./site.js";
import { makeScale } from "./palette.js";
import { createSearch } from "./search.js";
import { createTiles, equalEarth, fromMap, fromGlobe, cellAt, cellCentre } from "./story/tiles.js";

const $ = (id) => document.getElementById(id);
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const signed = (v, d = 2) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`;
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

const story = $("story"), stage = $("stage"), canvas = $("tiles"), word = $("word"), floor = stage.querySelector(".floor"), bar = document.querySelector(".bar"), themeColor = document.querySelector('meta[name="theme-color"]');
const scenes = [...story.querySelectorAll(".scene")], chapters = [...document.querySelectorAll(".chapters a")];

// Background and text colour of each scene, taken from the temperature scale.
const GROUND = ["#053061", "#0d4580", "#dfe8ec", "#dfe8ec", "#04213f", "#4e0418"];
const DARK_TEXT = [false, false, true, true, false, false];
const LAST = scenes.length - 1, INTRO = 2600;

let D = null, tiles = null, gl = null, box = {}, tops = [];
const pace = createPace();
let y = scrollY, x = 0, hold = 0, time = 0, intro = 0, born = 0, spinSpeed = 1;
let pointer = null, movedAt = -1e9, turned = 0, drag = null, look = null, lit = -1, over = null, playing = 0;

// ------------------------------------------------------------------- layout
const sideways = matchMedia("(max-height: 500px) and (orientation: landscape)"); // a phone on its side; same rule in home.css

/** The caption is as tall as its tallest scene, so its lines start at the same height in all six. */
function caption() {
  story.style.setProperty("--cap", "0px");
  const cap = Math.max(...scenes.map((el) => el.querySelector(".say").offsetHeight));
  story.style.setProperty("--cap", `${cap}px`);
  return cap;
}

/** The big word runs from margin to margin, unless that would fill a short window. */
function fitWord(w, room) {
  if (!word.offsetHeight) return 0;
  const range = document.createRange(), gutter = parseFloat(getComputedStyle($("era")).left);
  word.style.fontVariationSettings = '"YEAR" 1979'; word.style.fontSize = "100px";
  range.selectNodeContents(word);
  const size = Math.min(((w - 2 * gutter) / range.getBoundingClientRect().width) * 100, (room * 0.5) / 0.77);
  word.style.fontSize = `${size}px`;
  painted = "";
  return size * 0.77;
}

function layout() {
  const w = innerWidth, h = stage.clientHeight, view = scenes[0].querySelector(".copy").offsetHeight, top = bar.offsetHeight;
  const side = sideways.matches, narrow = w < 700 && !side, cap = caption(), rot = box?.rot ?? null;
  tops = scenes.map((el) => el.offsetTop + story.offsetTop);
  // The picture gets everything the caption leaves: [left, top, width, height].
  const [px, py, pw, ph] = side ? [w * 0.46, top, w * 0.54, view - top] : [0, top, w, view - cap - top], mid = px + pw / 2;
  const tall = fitWord(w, ph);
  // The first planet rises from behind the caption, over the lower part of the word.
  const rise = tall ? word.offsetTop + tall * 0.62 : py + ph * 0.06, room = py + ph - rise, r1 = Math.min(room / 1.62, pw * 0.44), r2 = Math.min((ph - (narrow ? 34 : 0)) * 0.46, pw * 0.44);
  const small = narrow && ph < 300, [above, below] = side || small ? [12, 12] : [76, 48], fits = (ph - above - below) / 2.64, mapScale = narrow ? Math.min(fits, 150) : Math.min(fits, (pw * 0.92) / 5.41);
  const chart = narrow ? [Math.max(w * 0.17, 66), py + 40, w * 0.95 - Math.max(w * 0.17, 66), ph - 40 - 62] : side ? [px + pw * 0.15, py + 26, pw * 0.76, ph - 26 - 56] : [mid - Math.min(pw * 0.36, 520), py + 40, Math.min(pw * 0.72, 1040), ph - 40 - 46];
  $("callouts").hidden = small; // no room for labels on the smallest phones
  const date = narrow ? 34 : 0, r3 = Math.min(ph * 1.25, pw * 0.78);
  box = {
    w, h, view, narrow, side, top, end: story.offsetTop + story.offsetHeight,
    first: [mid, rise + clamp(room / 2, r1, r1 * 1.15), r1],
    second: [mid, py + (ph + date) * 0.5, r2],
    flat: [mid, py + above + fits * 1.32, mapScale],
    chart, stripes: [px, py, pw, ph + 1],
    last: [mid, py + ph * 0.16 + r3, r3],
  };
  // Everything that reads the globe between frames needs these before the next one is drawn.
  box.globe = lerp(box.first, box.second, smooth(0, 1, clamp(x)));
  box.rot = rot;
  resize();
  drawAxes();
}
function resize() {
  box.dpr = pace.density(box.w, box.h);
  canvas.width = Math.round(box.w * box.dpr); canvas.height = Math.round(box.h * box.dpr);
  painted = "";
}

function drawAxes() {
  const [cx, cy, cw, ch] = box.chart, base = cy + ch, X = (v) => cx + ((v + 0.3) / 1.6) * cw;
  const tick = (left, topPx, text, cls = "") => `<span class="${cls}" style="left:${left}px;top:${topPx}px">${text}</span>`;
  $("axes").innerHTML = (box.narrow || box.side ? tick(cx + cw / 2, base + 40, "°C per decade") : "") + [0, 0.4, 0.8, 1.2].map((v) => `<i style="left:${X(v)}px;top:${cy}px;height:${ch}px;opacity:${v ? 0.18 : 0.8}"></i>${tick(X(v), base + 18, v ? (v === 1.2 && !box.narrow && !box.side ? "+1.2 °C per decade" : `+${v}`) : "0")}`).join("")
    + [[D.facts.global, 0, 180, "Planet"], [D.facts.arctic, 0, 24, "Arctic"]].map(([v, a, b, name]) => `<i class="mean" style="left:${X(v)}px;top:${cy + (a / 180) * ch - 6}px;height:${((b - a) / 180) * ch + 6}px"></i><span class="mean" style="left:${X(v) + (box.narrow ? (v > 0.5 ? 10 : -10) : 0)}px;top:${cy - 18}px">${name} ${signed(v)}</span>`).join("")
    + [60, 30, 0, -30, -60].map((l) => tick(cx - 8, cy + ((90 - l) / 180) * ch, l ? `${Math.abs(l)}°${l > 0 ? "N" : "S"}` : "Equator", "lat")).join("");
}

// ---------------------------------------------------------------- the clock
/** Scene number and how far its reading pause has run, from the scroll position. */
function clock(at) {
  const { view } = box;
  for (let i = LAST; i >= 0; i--) {
    if (at < tops[i] && i > 0) continue;
    const next = tops[i + 1] ?? Infinity, pause = Math.max(1, Math.min(next, box.end) - view - tops[i]);
    if (at <= next - view) return [i, clamp((at - tops[i]) / pause)];
    return [i + clamp((at - (next - view)) / view), 1];
  }
  return [0, 0];
}

/** The scroll position for a scene number and pause: the reverse of clock(). */
function scrollFor(at, paused) {
  const i = Math.floor(at), next = tops[i + 1] ?? Infinity;
  if (at > i) return next - box.view + (at - i) * box.view;
  return tops[i] + paused * Math.max(1, Math.min(next, box.end) - box.view - tops[i]);
}

let shownScene = -1, shownDecade = -1, tone = "";
function setCopy() {
  const now = Math.round(x), d = x - now, dark = DARK_TEXT[now];
  // Each part of the line fills while its scene is on screen.
  chapters.forEach((a, i) => a.style.setProperty("--p", i < now ? 1 : i > now ? 0 : (d < 0 ? 0.3 * (d + 0.5) : d > 0 ? 0.85 + 0.3 * d : 0.15 + 0.7 * hold).toFixed(3)));
  if (now !== shownScene) {
    shownScene = now;
    scenes.forEach((el, i) => el.classList.toggle("on", i === now));
    chapters.forEach((a, i) => (i === now ? a.setAttribute("aria-current", "step") : a.removeAttribute("aria-current")));
  }
  // Words and ground change together, halfway between two scenes. The stylesheet does the fading.
  // Solid as soon as the last scene starts to slide under it, so the links stay readable.
  const past = y > box.end - box.view + 4, next = `${past}${now}`;
  if (next === tone) return;
  tone = next;
  bar.classList.toggle("over", !past);
  if (past) bar.style.removeProperty("--bar-ink");
  else bar.style.setProperty("--bar-ink", dark ? "#04213f" : "#f3f8fa");
  for (const el of [stage, floor]) el.style.backgroundColor = GROUND[now];
  themeColor.content = past ? GROUND[0] : GROUND[now];
  story.classList.toggle("ink-dark", dark);
}

/** The decade shown on the globe: 0 = 1900–09 … 12 = 2016–25. */
const eraAt = () => (x < 1 ? 0 : x > 1 ? 12 : 12 * smooth(0.02, 0.94, hold));
function setDecade(era) {
  const k = Math.round(era);
  if (k === shownDecade) return;
  shownDecade = k;
  const d = D.decades[k], last = k === 12;
  $("when").textContent = last ? "2016–25" : `the ${d.from}s`;
  $("share").textContent = `${Math.round(d.warmer * 100)}%`;
  $("era").textContent = `${d.from}–${String(d.to).slice(2)}`;
  $("era").style.fontVariationSettings = `"YEAR" ${1979 + k * 3}`;
  [...$("decades").children].forEach((el, i) => el.classList.toggle("on", i <= k));
}

// --------------------------------------------------------------- drawing it
let painted = "";
function frame() {
  const s = clamp(x - 1, 0, 4), era = eraAt(), toMap = clamp(x - 1), fly = clamp(x);
  setDecade(era);

  // The word melts as the first scene ends and freezes while the planet forms.
  if (x < 1.05) {
    const melt = Math.max(clamp(x * 1.15), 1 - smooth(0.1, 0.9, intro));
    word.style.fontVariationSettings = `"YEAR" ${Math.round(1979 + 71 * melt)}`;
    word.style.opacity = 1 - smooth(0.15, 0.5, x);
  } else word.style.opacity = 0;
  $("era").style.opacity = smooth(0.55, 0.85, x) * (1 - smooth(1.06, 1.3, x));
  $("callouts").style.opacity = smooth(1.86, 2, x) * (1 - smooth(2.02, 2.14, x));
  $("axes").style.opacity = smooth(2.86, 3, x) * (1 - smooth(3.02, 3.14, x));

  // One turn of the planet, straightened out as the map opens.
  const spin = s > 2.5 ? 1 : 1 - clamp(toMap * 1.6), wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;
  let lon = wrap(time * 5 + 40 + turned) * spin, tilt = -18 * spin;
  if (look && x > 4.5) { const e = 1 - Math.exp(-6 * look.dt); look.at = [look.at[0] + wrap(look.to[0] - look.at[0]) * e, look.at[1] + (look.to[1] - look.at[1]) * e]; [lon, tilt] = look.at; }
  box.rot = [lon, tilt];
  if (box.narrow) box.flat[0] = box.w * (0.5 + (0.5 - smooth(0, 1, x > 2 ? 1 : x < 2 ? 0 : hold)) * 1.02);
  box.globe = lerp(box.first, box.second, smooth(0, 1, fly));
  if (box.narrow) placeCallouts();

  const f = {
    w: box.w, h: box.h, s, era, other: era < 6 ? 12 : 0, rate: clamp(toMap * 1.25), lens: 1 - smooth(1.05, 1.3, x), intro, time, rot: box.rot,
    globe: box.globe, flat: box.flat, chart: box.chart, stripes: box.stripes, end: box.last, lit, pick: over?.year ?? -1,
  };
  const key = [x.toFixed(4), hold.toFixed(3), intro.toFixed(3), spin && !calm.matches ? time.toFixed(3) : lon.toFixed(2), tilt.toFixed(2), lit, f.pick, canvas.width].join();
  if (key === painted && !(pointer || performance.now() - movedAt < 3500)) return false;
  painted = key;
  tiles.draw(f);
  return true;
}

function placeCallouts() {
  const [cx, cy, k] = box.flat;
  for (const el of $("callouts").children) {
    const [px, py] = equalEarth(+el.dataset.lon, +el.dataset.lat);
    el.style.transform = `translate3d(${(cx + px * k).toFixed(1)}px,${(cy - py * k).toFixed(1)}px,0)`;
    // On a phone the map slides past, so keep the label itself on screen.
    const label = el.firstElementChild, x0 = cx + px * k, wide = label.offsetWidth;
    label.style.left = box.narrow && x0 > 0 && x0 < box.w ? `${Math.min(0, box.w - 10 - wide - x0).toFixed(1)}px` : "";
  }
}

// ---------------------------------------------------------- reading a tile
const value = (c) => { const v = D.slope[c]; return v > -32768 ? v / 1000 : NaN; };
const decadeMean = (c, k) => { const b = D.decadeGrid[k * D.slope.length + c]; return b === 255 ? NaN : (b / 254) * 8 - 4; };
const nameOf = (c) => cap(D.names[D.name[c]]);
const coords = ([lon, lat]) => `${Math.abs(lat)}°${lat < 0 ? "S" : "N"}, ${Math.abs(lon)}°${lon < 0 ? "W" : "E"}`;

function tileUnder(p) {
  if (!p || !box.rot || (box.side ? p[0] < box.stripes[0] : p[1] > box.stripes[1] + box.stripes[3])) return -1;
  const at = x < 1.1 ? fromGlobe(p, box.globe, box.rot) : Math.abs(x - 2) < 0.06 ? fromMap(p, box.flat) : x > 4.92 ? fromGlobe(p, box.last, box.rot) : null;
  return at ? cellAt(at) : -1;
}

let read = null;
const hovers = matchMedia("(hover: hover)"), readout = document.querySelector("#scene-then .readout");
function readTile() {
  const p = pointer && performance.now() - movedAt < 9000 ? pointer : null;
  const c = tileUnder(p), firstScene = x < 0.12;
  over = null;
  if (Math.abs(x - 4) < 0.04 && p && p[0] > box.stripes[0] && p[1] > box.top && p[1] < box.top + box.stripes[3]) over = { year: clamp(Math.floor(((p[0] - box.stripes[0]) / box.stripes[2]) * D.series.length), 0, D.series.length - 1) };
  const key = `${firstScene ? "a" : "b"}${c}|${over?.year ?? ""}|${Math.round(x)}`;
  if (key !== read) {
    read = key;
    if (firstScene) {
      const then = c < 0 ? D.decades[0].mean : decadeMean(c, 0), now = c < 0 ? D.decades[12].mean : decadeMean(c, 12);
      $("r-name").textContent = c < 0 ? "The whole planet" : nameOf(c);
      $("r-then").textContent = then === then ? `${signed(then, 1)} °C` : "Not measured";
      $("r-now").textContent = now === now ? `${signed(now, 1)} °C` : "Not measured";
    }
    const i = over ? over.year : D.facts.warmest.year - D.firstYear;
    $("y-year").textContent = D.firstYear + i;
    $("y-value").textContent = `${signed(D.series[i])} °C`;
    $("y-note").textContent = over && i !== D.facts.warmest.year - D.firstYear ? "Against the 1951–1980 average" : "The warmest year so far";
  }
  // Beside the pointer on the map and on the last globe.
  // In a window with no room for the read-out, the first planet uses it too.
  const tip = $("tip"), first = firstScene && hovers.matches && !readout.offsetHeight, show = c >= 0 && (x > 1.5 || first) && !drag?.moved, v = show ? value(c) : NaN;
  const nextLit = show && !first ? c : look && x > 4.5 ? look.cell : -1;
  if (first && show) {
    $("t-name").textContent = nameOf(c);
    $("t-value").textContent = `1900–09: ${$("r-then").textContent}`;
    $("t-note").textContent = `2016–25: ${$("r-now").textContent}`;
    lit = -1;
  } else if (nextLit !== lit) {
    lit = nextLit;
    if (show) {
      $("t-name").textContent = nameOf(c);
      $("t-value").textContent = v === v ? `${signed(v)} °C per decade` : "Too few measurements";
      $("t-note").textContent = `${coords(cellCentre(c))}${v === v && !D.robust[c] ? ". Could be chance" : ""}`;
    }
  }
  tip.classList.toggle("on", show);
  if (show) {
    const { offsetWidth: tw, offsetHeight: th } = tip, left = clamp(p[0] + 20, 8, box.w - tw - 8), topPx = p[1] - th - 18 < box.top + 8 ? p[1] + 26 : p[1] - th - 18;
    tip.style.transform = `translate3d(${left}px,${topPx}px,0)`;
  }
  canvas.style.cursor = show && v === v ? "pointer" : x > 4.9 ? "grab" : "";
}

const atlasLink = (p) => `atlas.html#${new URLSearchParams({ d: "gistemp", s: "annual", y: `${D.start}-${D.end}`, p })}`;

// Until someone moves, a slow hand shows what the pointer can do.
function hand() {
  if (performance.now() - movedAt < 5000) return pointer;
  if (calm.matches || intro < 1 || x > 0.1) return null;
  const [cx, cy, r] = box.globe, a = time * 0.8;
  return [cx + r * 0.62 * Math.sin(a), cy + r * 0.5 * Math.sin(a * 1.63 + 0.8)];
}

// ---------------------------------------------------------------- the loop
let last = performance.now(), onStage = true, drew = false;
function tick(now) {
  requestAnimationFrame(tick);
  const gap = now - last, dt = Math.min(64, gap); last = now;
  if (!onStage) return;
  if (pace.tick(gap, drew)) resize(); // redrawn below, in this same frame
  if (playing) {
    playing = Math.min(1, playing + dt / 900);
    scrollBy({ top: (dt / 1000) * box.view * 0.5 * playing, behavior: "instant" });
    if (scrollY >= tops[LAST] - 2) play(false);
  }
  y = calm.matches ? scrollY : Math.abs(scrollY - y) < 0.3 ? scrollY : y + (scrollY - y) * (1 - Math.exp(-dt / 120));
  [x, hold] = clock(y);
  if (calm.matches) x = Math.round(x);
  if (!born) born = now;
  intro = calm.matches || x > 0.5 ? 1 : Math.max(intro, clamp((now - born) / INTRO));
  const reading = (lit >= 0 || drag) && x > 4.5;
  spinSpeed += ((reading ? 0 : 1) - spinSpeed) * (1 - Math.exp(-dt / 260));
  if (!calm.matches) time += (dt / 1000) * spinSpeed;
  if (look) look.dt = dt / 1000;
  setCopy();
  readTile();
  tiles.stir(dt / 1000, x < 3.3 || x > 4.7 ? hand() : null, box.w, box.h, Math.min(box.w, box.h) * (x > 1.2 ? 0.1 : 0.17));
  drew = frame();
}

function play(on) {
  playing = on ? 0.01 : 0;
  for (const b of document.querySelectorAll("[data-play]")) b.querySelector("span").textContent = on ? "Pause" : b.dataset.play;
  $("pause").hidden = !on;
}

// ------------------------------------------------------------------- input
function bind() {
  const point = (e) => { pointer = [e.clientX, e.clientY - stage.getBoundingClientRect().top]; movedAt = performance.now(); };
  addEventListener("pointermove", (e) => {
    point(e);
    if (drag && x > 4.9) {
      const dx = e.clientX - drag.x;
      if (Math.abs(dx) > 5) drag.moved = true;
      if (drag.moved) { look = null; turned += (e.clientX - drag.last) * (60 / box.last[2]); }
      drag.last = e.clientX;
    }
  }, { passive: true });
  document.documentElement.addEventListener("pointerleave", () => { pointer = null; });
  canvas.addEventListener("pointerdown", (e) => { point(e); drag = { x: e.clientX, y: e.clientY, last: e.clientX, moved: false }; }, { passive: true });
  addEventListener("pointercancel", () => { drag = null; });
  addEventListener("pointerup", (e) => {
    const d = drag; drag = null;
    if (!d || d.moved || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 8 || (x < 1.9)) return;
    const c = tileUnder(pointer);
    if (c >= 0 && value(c) === value(c)) location.href = atlasLink(`c${c}`);
  });

  document.addEventListener("click", (e) => {
    if (e.target.closest("[data-play]")) {
      if (playing) play(false);
      else if (calm.matches) scrollTo({ top: tops[1], behavior: "instant" });
      else play(true);
    }
    if (e.target.closest(".chapters a")) play(false);
  });
  for (const type of ["wheel", "touchmove"]) addEventListener(type, () => playing && play(false), { passive: true });
  addEventListener("keydown", (e) => { if (playing && ["ArrowDown", "ArrowUp", "PageDown", "PageUp", "Home", "End", " ", "Escape"].includes(e.key) && !e.target.closest("[data-play]")) play(false); });
  // Tabbing into a scene that is not on screen brings it on screen.
  scenes.forEach((el, i) => el.addEventListener("focusin", () => { if (Math.abs(x - i) > 0.15) scrollTo({ top: tops[i], behavior: calm.matches ? "instant" : "smooth" }); }));

  const lookAt = (p) => {
    if (!p) return;
    const c = cellAt([p.lon, p.lat]);
    look = { at: look?.at ?? box.rot, to: [-p.lon, clamp(-p.lat, -50, 30) + 22], dt: 0, cell: c };
  };
  createSearch($("find"), {
    onPreview: lookAt,
    onChoose: (p) => {
      lookAt(p);
      const link = atlasLink(p.type === "country" ? `n${p.name}` : `c${cellAt([p.lon, p.lat])}`);
      setTimeout(() => { location.href = link; }, calm.matches ? 0 : 650);
    },
  });

  let width = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === width && (box.narrow || box.side)) return; // a phone's address bar sliding away
    width = innerWidth;
    const place = onStage ? [x, hold] : null;
    layout();
    placeCallouts();
    if (place) { scrollTo({ top: scrollFor(...place), behavior: "instant" }); y = scrollY; } // keep the reader's place
  });
  // Reports can arrive in batches. Only the newest one is true now.
  new IntersectionObserver((entries) => { onStage = entries.at(-1).isIntersecting; if (!onStage) { tone = ""; y = scrollY; [x, hold] = clock(y); setCopy(); } }).observe(stage);
}

// -------------------------------------------------------------------- boot
async function load() {
  const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r; };
  const [json, buffer] = await Promise.all([get("data/story.json").then((r) => r.json()), get("data/story.bin").then((r) => r.arrayBuffer())]);
  const part = (key, Type) => new Type(buffer, ...json.layout[key]);
  return { ...json, slope: part("slope", Int16Array), name: part("name", Uint16Array), coast: part("coast", Int16Array), robust: part("robust", Uint8Array), decadeGrid: part("decades", Uint8Array) };
}

function start() {
  const trendScale = makeScale("temperature", D.step), yearScale = makeScale("temperature", D.yearStep);
  tiles = createTiles(gl, { slope: D.slope, robust: D.robust, decades: D.decadeGrid, coast: D.coast }, {
    years: D.series.length,
    trendColor: (c) => { const v = value(c); return v === v ? trendScale.color(v) : null; },
    yearColor: (i) => yearScale.color(D.series[i] ?? 0),
  });
}

async function boot() {
  gl = canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
  if (!gl) throw new Error("WebGL 2 is not available");
  D = await load();
  start();
  canvas.addEventListener("webglcontextlost", (e) => { e.preventDefault(); onStage = false; });
  canvas.addEventListener("webglcontextrestored", () => { start(); painted = ""; onStage = true; });
  document.documentElement.classList.add("story-on");
  layout();
  placeCallouts();
  bind();
  // Draw each scene once now, so the graphics driver has nothing left to compile mid-scroll.
  const real = [x, intro];
  [x, hold] = clock(y);
  for (const at of [0, 1.5, 2.5, 3.5, 4.5, 5]) { x = at; intro = 1; frame(); }
  [x, intro] = real;
  painted = "";
  pace.start();
  requestAnimationFrame(tick);
  document.fonts?.ready.then(() => { layout(); placeCallouts(); });
}

boot().catch((error) => {
  console.warn("The animated story is off:", error);
  document.documentElement.classList.add("story-off");
  createSearch($("find"), { onChoose: (p) => { location.href = `atlas.html#d=gistemp&s=annual&y=1981-2025&p=${p.type === "country" ? `n${encodeURIComponent(p.name)}` : `c${cellAt([p.lon, p.lat])}`}`; } });
});

// For tests: jump to a scene without waiting for the scroll to settle.
globalThis.driftStory = {
  get state() { return { x, hold, intro, ready: !!tiles, dpr: box.dpr, era: shownDecade }; },
  tops: () => tops, view: () => box.view, box: () => box,
  cost() { const t = performance.now(); painted = ""; frame(); gl.finish(); return performance.now() - t; },
};
