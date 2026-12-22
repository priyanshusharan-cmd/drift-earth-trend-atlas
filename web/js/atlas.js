// The atlas: computes a trend for every grid cell in web workers, draws the
// result, and keeps the whole view in the address bar so it can be shared.

import { loadCatalog, loadWorld, loadMeta, loadCube, cubeUrl, cellSeries, grid } from "./data.js";
import { trend, pettitt, effectiveYears, regionalSeries, fdrThreshold } from "./stats.js";
import { niceStep, makeScale, mix, onBlue } from "./palette.js";
import { createMap, boxPolygon } from "./map.js";
import { seriesChart, zonalChart, timeline, fmt } from "./chart.js";
import { areaShares, zonalProfile, hotspots, areaFraction } from "./findings.js";
import { createGazetteer } from "./places.js";
import { createSearch, loadPlaces } from "./search.js";
import { enhanceSelect, enhanceSegmented } from "./picker.js";
import { renderExplainer } from "./explain.js";
import { renderStripes } from "./stripes.js";
import { showCases } from "./cases.js";
import { calm } from "./site.js";

const d3 = globalThis.d3;
const topojson = globalThis.topojson;
const $ = (id) => document.getElementById(id);

const MIN_SPAN = 10;      // shortest window, in years
const FDR_Q = 0.10;       // Wilks (2016): q = 2α for α = 0.05
const REL_MIN_MEAN = 0.1; // mm/day below which a relative trend is meaningless

const app = {
  catalog: null, meta: null, g: null, cube: null, field: null,
  display: null, scale: null, threshold: 0, clusters: [], names: new Map(),
  state: { ds: null, season: "annual", start: null, end: null, units: "abs", robustOnly: true, sel: { type: "globe" }, mode: "trend", year: null, view: null },
  counts: {}, cities: null, arrived: false,
  job: 0,
};

// ---------------------------------------------------------------- theme
function cssVar(name) {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
}
function mapTheme() {
  return {
    nodata: cssVar("--nodata"), coast: cssVar("--coast"), border: cssVar("--border"),
    graticule: cssVar("--graticule"), outline: cssVar("--outline"), hover: cssVar("--hover"),
    select: cssVar("--select"), halo: cssVar("--halo"),
  };
}
function applyTheme() {
  app.map?.setTheme(mapTheme());
  if (app.field) render();
}

// ---------------------------------------------------------------- url state
function readHash() {
  const p = new URLSearchParams(location.hash.slice(1));
  const s = app.state;
  if (p.get("d")) s.ds = p.get("d");
  if (p.get("s")) s.season = p.get("s");
  const y = p.get("y")?.match(/^(\d{4})-(\d{4})$/);
  if (y) { s.start = +y[1]; s.end = +y[2]; }
  if (p.get("u") === "rel") s.units = "rel";
  if (p.get("f") === "0") s.robustOnly = false;
  const sel = p.get("p");
  if (sel?.startsWith("c")) s.sel = { type: "cell", cell: +sel.slice(1) };
  const b = sel?.match(/^b(-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)$/);
  if (b) s.sel = { type: "box", box: b.slice(1).map(Number) };
  if (sel?.startsWith("n")) s.sel = { type: "country", name: sel.slice(1) };
  if (/^r\d+$/.test(sel ?? "")) s.sel = { type: "cluster", peak: +sel.slice(1) };
  if (/^\d{4}$/.test(p.get("m") ?? "")) { s.mode = "year"; s.year = +p.get("m"); }
  if (["flat", "globe"].includes(p.get("v"))) s.view = p.get("v");
}
function writeHash() {
  const s = app.state;
  const p = new URLSearchParams({ d: s.ds, s: s.season, y: `${s.start}-${s.end}` });
  if (s.units === "rel") p.set("u", "rel");
  if (!s.robustOnly) p.set("f", "0");
  if (s.sel.type === "cell") p.set("p", `c${s.sel.cell}`);
  if (s.sel.type === "box") p.set("p", `b${s.sel.box.map((v) => v.toFixed(1)).join(",")}`);
  if (s.sel.type === "country") p.set("p", `n${s.sel.name}`);
  if (s.sel.type === "cluster") p.set("p", `r${s.sel.peak}`);
  if (s.mode === "year") p.set("m", s.year);
  if (s.view) p.set("v", s.view);
  if (app.caseId) p.set("k", app.caseId);
  history.replaceState(null, "", `#${p}`);
}

// ---------------------------------------------------------------- controls
function option(value, label, selected) {
  const o = document.createElement("option");
  o.value = value; o.textContent = label; o.selected = selected;
  return o;
}
function fillYearSelects() {
  const { meta, state: s } = app;
  const season = meta.seasons[s.season];
  $("start").replaceChildren(...d3.range(season.firstYear, season.lastYear - MIN_SPAN + 2).map((y) => option(y, y, y === s.start)));
  $("end").replaceChildren(...d3.range(s.start + MIN_SPAN - 1, season.lastYear + 1).map((y) => option(y, y, y === s.end)));
}
function clampWindow() {
  const { meta, state: s } = app;
  const season = meta.seasons[s.season];
  const [defStart, defEnd] = meta.defaultWindow;
  if (s.start == null || s.start < season.firstYear) s.start = Math.max(season.firstYear, defStart ?? season.firstYear);
  if (s.end == null || s.end > season.lastYear) s.end = defEnd ?? season.lastYear;
  if (s.end > season.lastYear) s.end = season.lastYear;
  if (s.end - s.start + 1 < MIN_SPAN) s.start = Math.max(season.firstYear, s.end - MIN_SPAN + 1);
  if (s.end - s.start + 1 < MIN_SPAN) s.end = Math.min(season.lastYear, s.start + MIN_SPAN - 1);
}
function bindControls() {
  $("dataset").addEventListener("change", (e) => switchDataset(e.target.value).catch((error) => showError(error.message)));
  $("season").addEventListener("change", async (e) => {
    app.state.season = e.target.value;
    clampWindow();
    fillYearSelects();
    try { await loadSeason(); } catch (error) { showError(error.message); return; }
    compute();
  });
  $("start").addEventListener("change", (e) => { app.state.start = +e.target.value; fillYearSelects(); compute(); });
  $("end").addEventListener("change", (e) => { app.state.end = +e.target.value; fillYearSelects(); compute(); });
  $("robust-only").addEventListener("change", (e) => { app.state.robustOnly = e.target.checked; render(); });
  document.querySelectorAll('input[name="units"]').forEach((r) =>
    r.addEventListener("change", (e) => { app.state.units = e.target.value; render(); }));
  $("reset-place").addEventListener("click", () => { $("find-input").value = ""; select({ type: "globe" }); });
  document.querySelectorAll('input[name="view"]').forEach((r) =>
    r.addEventListener("change", (e) => { app.state.view = e.target.value; setView(e.target.value); writeHash(); }));
  $("copy-link").addEventListener("click", copyLink);
  $("retry").addEventListener("click", () => location.reload());
  $("controls").addEventListener("submit", (e) => e.preventDefault());
  document.querySelectorAll('input[name="mode"]').forEach((r) =>
    r.addEventListener("change", (e) => setMode(e.target.value)));
  $("play").addEventListener("click", togglePlay);
  $("year").addEventListener("input", (e) => { stopPlaying(); app.state.year = +e.target.value; paintMaps(); });
  $("year").addEventListener("change", writeHash);
  $("download").addEventListener("click", downloadSeries);
}

// ---------------------------------------------------------------- loading
async function switchDataset(id, keep = false) {
  const s = app.state;
  const prev = app.meta, was = app.g;
  app.meta = await loadMeta(id);
  app.g = grid(app.meta);
  s.ds = id;
  if (!app.meta.seasons[s.season]) s.season = "annual";
  if (!keep && prev && prev.id !== id) {
    s.start = null; s.end = null;
    // Stay on the same place. Grids differ, so find the tile that covers it.
    if (s.sel.type === "cell") s.sel = { type: "cell", cell: app.g.cellAt(...was.center(s.sel.cell)) };
    if (s.sel.type === "cluster") s.sel = { type: "globe" };
  }
  if (s.sel.type === "cell" && !(s.sel.cell >= 0 && s.sel.cell < app.g.size)) s.sel = { type: "globe" };
  if (!app.meta.relativeUnits) s.units = "abs";
  clampWindow();
  app.names.clear();
  app.map.setGrid(app.meta, app.g);
  app.map.setColors(new Array(app.g.size).fill(null));

  $("season").replaceChildren(...Object.entries(app.meta.seasons).map(([k, v]) =>
    option(k, k === "annual" ? "Whole year" : v.label, k === s.season)));
  fillYearSelects();
  $("units-group").hidden = !app.meta.relativeUnits;
  $("units-abs").textContent = app.meta.units;
  document.querySelector(`input[name="units"][value="${s.units}"]`).checked = true;
  renderSources();
  await loadSeason();
  compute();
}

async function loadSeason() {
  app.cube = await loadCube(app.meta, app.state.season);
}

/** Trend for every cell, split across a pool of workers. */
function compute() {
  const { meta, g, state: s } = app;
  stopPlaying();
  const season = meta.seasons[s.season];
  const id = ++app.job;
  const t0 = performance.now();
  // A newer request makes the running one useless; stop it rather than queue behind it.
  if (app.inFlight) app.workers = app.workers.map((w) => { w.terminate(); return makeWorker(); });
  app.inFlight = true;
  const pool = app.workers;
  const chunk = Math.ceil(g.size / pool.length);
  const progress = new Array(pool.length).fill(0);
  const parts = [];
  const field = {
    slope: new Float32Array(g.size), lower: new Float32Array(g.size), upper: new Float32Array(g.size),
    p: new Float32Array(g.size), mean: new Float32Array(g.size), valid: new Uint8Array(g.size),
  };
  const bar = $("busy");
  bar.hidden = false;
  bar.firstElementChild.style.width = "4%";

  pool.forEach((worker, w) => {
    const from = w * chunk, to = Math.min(g.size, from + chunk);
    worker.onmessage = ({ data }) => {
      if (data.id !== app.job) return;
      if (data.error) { showError(data.error); return; }
      if (data.progress != null) {
        progress[w] = data.progress;
        bar.firstElementChild.style.width = `${Math.round((progress.reduce((a, b) => a + b, 0) / pool.length) * 100)}%`;
        return;
      }
      for (const key of Object.keys(field)) field[key].set(data[key], data.from);
      parts.push(w);
      if (parts.length < pool.length) return;
      bar.hidden = true;
      app.inFlight = false;
      app.field = field;
      app.threshold = fdrThreshold(field.p, FDR_Q);
      app.fits = new Map();
      app.took = (performance.now() - t0) / 1000;
      render();
      arrive();
    };
    const url = cubeUrl(meta, s.season);
    // Each worker gets its own copy of the grids only when the season changes.
    const values = worker.dataUrl === url ? undefined : app.cube;
    worker.dataUrl = url;
    worker.postMessage({
      id, url, values,
      firstYear: season.firstYear, start: s.start, end: s.end,
      nLat: g.nLat, nLon: g.nLon, fill: meta.fill, scale: meta.scale,
      minYears: MIN_SPAN, from, to,
    });
  });
}

function showError(message) {
  $("busy").hidden = true;
  app.inFlight = false;
  $("answer").textContent = `The atlas could not finish: ${message.replace(/\.$/, "")}. Check your connection, then try again.`;
  $("retry").hidden = false;
}

// ---------------------------------------------------------------- derived values
const unitLabel = () => (app.state.units === "rel" ? "%" : app.meta.units);
/** Follows a number: "0.22 °C per decade", but "3% per decade". */
const perDecade = () => (app.state.units === "rel" ? "% per decade" : ` ${app.meta.units} per decade`);
const robust = (c) => app.field.p[c] <= app.threshold;
// Enough decimals that small trends (e.g. 0.004 mm/day) are not shown as zero.
const dg = (v) => {
  const a = Math.abs(v);
  if (app.state.units === "rel") return a >= 1 || a === 0 ? 1 : 2;
  return a >= 0.095 || a === 0 ? 2 : a >= 0.0095 ? 3 : 4;
};

function displayField() {
  const { slope, mean } = app.field;
  if (app.state.units !== "rel") return slope;
  return slope.map((v, c) => (mean[c] > REL_MIN_MEAN ? (v / mean[c]) * 100 : NaN));
}

function placeName(cell) {
  if (!app.names.has(cell)) app.names.set(cell, app.gazetteer.name(app.g.center(cell)));
  return app.names.get(cell);
}

function cellsInBox([x0, y0, x1, y1]) {
  const out = [];
  for (let c = 0; c < app.g.size; c++) {
    const [lon, lat] = app.g.center(c);
    if (lon >= x0 && lon <= x1 && lat >= y0 && lat <= y1) out.push(c);
  }
  return out;
}

/** Name a set of cells by the countries and oceans covering most of them. */
function describeCells(cells) {
  const area = new Map();
  for (const c of cells) {
    const n = placeName(c);
    if (n.startsWith("waters near")) continue;
    area.set(n, (area.get(n) ?? 0) + app.g.weight(c));
  }
  const ranked = [...area].sort((a, b) => b[1] - a[1]).map(([n]) => n);
  if (!ranked.length) return { label: placeName(cells[Math.floor(cells.length / 2)]), more: 0 };
  const top = ranked.slice(0, 3);
  const label = top.length === 1 ? top[0] : `${top.slice(0, -1).join(", ")} and ${top[top.length - 1]}`;
  return { label, more: ranked.length - top.length };
}

function windowSlice(years, values) {
  const { start, end } = app.state;
  const ys = [], vs = [];
  years.forEach((y, i) => { if (y >= start && y <= end) { ys.push(y); vs.push(values[i]); } });
  return { ys, vs };
}

/** Full-record series for the current selection, in display units. */
function selectionSeries() {
  const { meta, g, cube, state: s } = app;
  const season = meta.seasons[s.season];
  const years = d3.range(season.firstYear, season.lastYear + 1);
  let values, cells;
  if (s.sel.type === "cell") {
    values = cellSeries(meta, cube, s.season, s.sel.cell).values;
  } else {
    cells = s.sel.type === "box" ? cellsInBox(s.sel.box)
      : s.sel.type === "globe" ? d3.range(g.size)
      : s.sel.cells;
    values = Array.from(regionalSeries(cube, years.length, cells, meta.lat, g.nLon, meta.fill, meta.scale));
  }
  return { years, values, cells };
}

function toDisplay(values, windowMean) {
  if (app.state.units !== "rel") return values;
  return values.map((v) => ((v - windowMean) / windowMean) * 100);
}

// ---------------------------------------------------------------- arrivals
// Charts play their entrance the first time they are seen, and again when
// they change while on screen.
const seen = new WeakSet();
const onScreen = new WeakSet();
const animateIfSeen = (el) => !calm.matches && seen.has(el) && onScreen.has(el);
function setupReveals() {
  const io = new IntersectionObserver((entries) => {
    for (const e of entries) {
      const el = e.target;
      if (e.isIntersecting) onScreen.add(el); else onScreen.delete(el);
      if (!e.isIntersecting || seen.has(el) || !app.field) continue;
      seen.add(el);
      if (el.id === "zonal" || el.id === "hotspots") renderPatterns();
      if (el.id === "explain" && app.explain) renderExplainer(el, app.explain, !calm.matches);
      if (el.id === "stripes") renderRecord({ animate: !calm.matches });
    }
  }, { threshold: 0.2 });
  for (const id of ["zonal", "hotspots", "explain", "stripes"]) io.observe($(id));
}

// ---------------------------------------------------------------- render
function render() {
  if (!app.field) return;
  const { meta, g, state: s } = app;
  const display = displayField();
  app.display = display;
  const weights = Float64Array.from({ length: g.size }, (_, c) => g.weight(c));
  app.scale = makeScale(meta.palette, niceStep(display, weights));
  // How far cells without a robust trend fade, set per theme in CSS.
  const fadeTo = cssVar("--fade-to");
  const fade = parseFloat(cssVar("--fade-amount")) || 0.7;

  app.trendColors = new Array(g.size);
  for (let c = 0; c < g.size; c++) {
    const v = display[c];
    if (!(v === v)) { app.trendColors[c] = null; continue; }
    const col = app.scale.color(v);
    app.trendColors[c] = s.robustOnly && !robust(c) ? mix(col, fadeTo, fade) : col;
  }
  app.yearScale = null;
  app.clusters = hotspots({ slope: display, p: app.field.p }, g, app.threshold);
  resolveSelection();
  paintMaps({ fade: true });
  renderHero();
  renderPatterns();
  renderPlace({ animate: true });
  renderTimeline();
  renderRecord();
  writeHash();
}

/** Colour the map for the current mode: trend per decade or a single year. */
function paintMaps({ fade = false } = {}) {
  const yearMode = app.state.mode === "year";
  const colors = yearMode ? yearColors() : app.trendColors;
  app.map.setColors(colors, { fade });
  renderLegend();
  renderAtlasHeading();
  $("robust-toggle").hidden = yearMode;
  $("player").hidden = !yearMode;
}

function renderLegend() {
  const yearMode = app.state.mode === "year";
  const sc = yearMode ? app.yearScale : app.scale;
  const ramp = sc.ramp.map((c) => `<i style="background:${c}"></i>`).join("");
  const edges = sc.edges();
  // Class edges sit at half steps, so show as many decimals as step / 2 needs.
  const digits = (String(+(sc.step / 2).toPrecision(6)).split(".")[1] ?? "").length;
  // Label every other class edge, mirrored around zero (±0.5 step, ±2.5 steps, …).
  // Long labels would collide in the middle, so those start one class out.
  const first = digits > 1 ? 1 : 0;
  const ticks = edges.map((e, i) => Math.round(Math.abs(e) / sc.step - 0.5) % 2 === first
    ? `<span style="left:${((i + 1) / sc.ramp.length) * 100}%">${fmt(e, digits)}</span>` : "").join("");
  const cap = yearMode
    ? `Departure from the ${app.state.start}–${app.state.end} mean, ${unitLabel() === "%" ? "% of mean" : unitLabel()}`
    : `Trend, ${unitLabel()} per decade`;
  $("legend").innerHTML = `<p>${cap}</p><div class="scale-ramp">${ramp}</div><div class="scale-ticks">${ticks}</div>`;
  $("legend").setAttribute("aria-label", `Colour scale. ${cap}, from ${fmt(edges[0], digits)} to ${fmt(edges[edges.length - 1], digits)}.`);
}

/** The global mean series and its fit; three parts of the page use it. */
function globalFit() {
  const { meta, g, cube, state: s } = app;
  const key = `${meta.id}|${s.season}|${s.start}|${s.end}`;
  if (app.fits.has(key)) return app.fits.get(key);
  const season = meta.seasons[s.season];
  const years = d3.range(season.firstYear, season.lastYear + 1);
  const values = regionalSeries(cube, years.length, d3.range(g.size), meta.lat, g.nLon, meta.fill, meta.scale);
  const { ys, vs } = windowSlice(years, Array.from(values));
  const out = { fit: trend(ys, vs), mean: d3.mean(vs.filter((v) => v === v)), years, values };
  app.fits.set(key, out);
  return out;
}

function seasonPhrase() {
  const s = app.state;
  return s.season === "annual" ? "" : ` in ${app.meta.seasons[s.season].label}`;
}

// Numbers in the answer count from their previous value to the new one.
/** A number whose direction the sentence already gives: "warmed by 0.22". */
const size = (v) => fmt(v, dg(v)).replace(/^[+−]/, "");
function counter(key, value, kind) {
  const text = kind === "pct" ? pct(value) : size(value);
  return `<span class="num" data-key="${key}" data-kind="${kind}" data-value="${value}">${text}</span>`;
}
/** A place name inside a sentence: "the Arctic", "Kenya", "waters near Kenya". */
const inText = (name) => cap(name).replace(/^(The|Waters) /, (w) => w.toLowerCase());

function runCounters(root) {
  root.querySelectorAll(".num").forEach((el) => {
    const { key, kind } = el.dataset;
    const to = +el.dataset.value;
    const from = app.counts[key];
    app.counts[key] = to;
    if (calm.matches || from === undefined || from === to) return;
    const format = (v) => (kind === "pct" ? pct(v) : fmt(v, dg(to)).replace(/^[+−]/, ""));
    const t0 = performance.now();
    const step = (now) => {
      const k = Math.min(1, (now - t0) / 700);
      el.textContent = format(from + (to - from) * d3.easeCubicOut(k));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

// ---------------------------------------------------------------- year by year
function yearValue(c, t) {
  const raw = app.cube[t * app.g.size + c];
  if (raw === app.meta.fill) return NaN;
  const v = raw * app.meta.scale;
  const m = app.field.mean[c];
  if (!(m === m)) return NaN;
  if (app.state.units === "rel") return m > REL_MIN_MEAN ? ((v - m) / m) * 100 : NaN;
  return v - m;
}

function yearColors() {
  const { meta, g, state: s } = app;
  const season = meta.seasons[s.season];
  if (!app.yearScale) {
    // One fixed scale for the whole window, so years can be compared.
    const sample = [], weights = [];
    for (let y = s.start; y <= s.end; y++) {
      const t = y - season.firstYear;
      for (let c = 0; c < g.size; c += 3) { sample.push(yearValue(c, t)); weights.push(g.weight(c)); }
    }
    app.yearScale = makeScale(meta.palette, niceStep(sample, weights));
  }
  if (s.year == null || s.year < s.start || s.year > s.end) s.year = s.end;
  const t = s.year - season.firstYear;
  const colors = new Array(g.size);
  for (let c = 0; c < g.size; c++) {
    const v = yearValue(c, t);
    colors[c] = v === v ? app.yearScale.color(v) : null;
  }
  const slider = $("year");
  slider.min = s.start; slider.max = s.end; slider.value = s.year;
  $("year-out").textContent = s.year;
  app.timelineMarker?.(s.year);
  return colors;
}

function setMode(mode) {
  app.state.mode = mode;
  stopPlaying();
  if (mode === "trend") app.timelineMarker?.(null);
  if (!app.field) return;
  paintMaps({ fade: true });
  writeHash();
}

let playing = null;
function stopPlaying() {
  if (playing) cancelAnimationFrame(playing);
  playing = null;
  $("play").setAttribute("aria-pressed", "false");
  $("play").setAttribute("aria-label", "Play the years");
}
function togglePlay() {
  if (playing) { stopPlaying(); writeHash(); return; }
  const s = app.state;
  if (s.year >= s.end) s.year = s.start;
  $("play").setAttribute("aria-pressed", "true");
  $("play").setAttribute("aria-label", "Pause");
  // About six years a second: slow enough to read each map.
  let last = 0;
  const step = (now) => {
    if (now - last > 165) {
      last = now;
      paintMaps();
      if (s.year >= s.end) { stopPlaying(); writeHash(); return; }
      s.year++;
    }
    playing = requestAnimationFrame(step);
  };
  playing = requestAnimationFrame(step);
}

function renderHero() {
  const { meta, g, state: s } = app;
  const shares = areaShares({ slope: app.display, p: app.field.p }, g, app.threshold);
  const { fit, mean } = globalFit();
  const words = meta.words;
  const gSlope = s.units === "rel" ? (fit.slope * 10 / mean) * 100 : fit.slope * 10;
  const parts = [];
  const span = `Between ${s.start} and ${s.end}`;
  if (fit.p < 0.05) {
    parts.push(`${span}, Earth’s ${meta.name}${seasonPhrase()} ${fit.slope > 0 ? words.rise : words.fall} by <strong>${counter("global", Math.abs(gSlope), "size")}${perDecade()}</strong> on global average.`);
  } else {
    parts.push(`${span}, Earth’s ${meta.name}${seasonPhrase()} shows no robust global trend (${fmt(gSlope, dg(gSlope))}${perDecade()}, p = ${fit.p.toFixed(2)}).`);
  }
  if (shares) {
    parts.push(`Robust ${words.noun} covers <strong>${counter("up", shares.up, "pct")}</strong> of the surface with data, robust ${words.antiNoun} <strong>${counter("down", shares.down, "pct")}</strong>.`);
  }
  const up = app.clusters.find((k) => k.sign > 0);
  const down = app.clusters.find((k) => k.sign < 0);
  const lead = app.clusters[0];
  if (lead) {
    const other = lead.sign > 0 ? down : up;
    parts.push(`The strongest signal is over ${clusterButton(lead)} (${fmt(lead.mean, dg(lead.mean))}${perDecade()})${other ? `, while ${clusterButton(other)} ${other.sign > 0 ? words.rise : words.fall}` : ""}.`);
  }
  const done = app.field.valid.reduce((n, v) => n + (v > 0), 0);
  parts.push(`<span class="took">${done.toLocaleString("en")} tiles tested here in ${app.took.toFixed(1)} s.</span>`);
  $("answer").innerHTML = parts.join(" ");
  $("retry").hidden = true;
  runCounters($("answer"));

  if (shares) {
    const bar = $("shares");
    bar.hidden = false;
    const [down0, flat0, up0] = bar.querySelectorAll(".shares-bar span");
    const [falls, rises] = [-4, 4].map((k) => onBlue(app.meta.palette, k, 1));
    down0.style.flexBasis = `${shares.down * 100}%`;
    flat0.style.flexBasis = `${shares.flat * 100}%`;
    up0.style.flexBasis = `${shares.up * 100}%`;
    down0.style.background = falls;
    up0.style.background = rises;
    $("shares-key").innerHTML =
      `<span><i style="background:${falls}"></i>${cap(words.antiNoun)} <b>${pct(shares.down)}</b></span>` +
      `<span><i style="background:var(--nodata)"></i>No robust change <b>${pct(shares.flat)}</b></span>` +
      `<span><i style="background:${rises}"></i>${cap(words.noun)} <b>${pct(shares.up)}</b></span>`;
    bar.querySelector(".shares-bar").setAttribute("aria-label",
      `${pct(shares.up)} robust ${words.noun}, ${pct(shares.flat)} no robust change, ${pct(shares.down)} robust ${words.antiNoun}`);
  }
}

// Region names in the answer and the list can be opened on the map.
$("answer").addEventListener("click", (e) => {
  const k = app.clusters[e.target.closest("[data-cluster]")?.dataset.cluster];
  if (k) selectCluster(k);
});

const pct = (v) => (v < 0.005 && v > 0 ? "<1%" : `${Math.round(v * 100)}%`);

function clusterName(k) {
  // The spherical centroid; it is computed per cluster so it moves with the window.
  k.name ??= app.gazetteer.name(k.centroid);
  return k.name;
}

const clusterButton = (k) => `<button type="button" class="textlink" data-cluster="${app.clusters.indexOf(k)}">${clusterName(k)}</button>`;
function selectCluster(k) {
  select({ type: "cluster", peak: k.peak, cells: k.cells, name: clusterName(k), centroid: k.centroid });
}

function renderAtlasHeading() {
  const { meta, state: s } = app, name = cap(meta.name);
  // Word joiners keep "Jun–Aug" on one line of the heading.
  const season = s.season === "annual" ? "" : `${meta.seasons[s.season].label.replace("–", "\u2060–\u2060")} `;
  $("question").textContent = s.mode === "year"
    ? `${name}, ${season}${s.year ?? s.end}`
    : `${name}, ${season}${s.start}–${s.end}`;
  $("map-help").textContent = s.mode === "year"
    ? `Each tile is compared with its own ${s.start}–${s.end} average.`
    : `Each tile is ${meta.resolution.split(",")[0]} of ${meta.product}. ${currentView() === "flat" ? "Click one to read it, or drag to outline a region." : "Drag to spin the globe, click a tile to read it."}`;
}

function renderPatterns() {
  const { meta, g, state: s } = app;
  const rows = zonalProfile({ slope: app.display, p: app.field.p }, g, meta.lat, app.threshold);
  zonalChart($("zonal"), rows, app.scale.color, perDecade(), animateIfSeen($("zonal")));

  const ups = app.clusters.filter((k) => k.sign > 0);
  const downs = app.clusters.filter((k) => k.sign < 0);
  // Show the strongest regions of both signs so opposite trends are visible.
  const picked = [...ups.slice(0, 4), ...downs.slice(0, 3)].sort((a, b) => b.score - a.score);
  const list = $("hotspots");
  if (!picked.length) {
    list.innerHTML = `<li class="empty">No connected region has a robust trend in this window. Try a longer period.</li>`;
  } else {
    list.classList.toggle("stagger", animateIfSeen(list));
    list.replaceChildren(...picked.map((k, i) => {
      const li = document.createElement("li");
      li.style.setProperty("--i", i);
      const share = areaFraction(k.area, g);
      const [plon, plat] = g.center(k.peak);
      li.innerHTML = `<button type="button">
        <span class="sw" style="background:${app.scale.color(k.mean)}"></span>
        <span><span class="hs-name">${cap(clusterName(k))}</span>
          <span class="hs-meta">${share < 0.001 ? "Under 0.1" : (share * 100).toFixed(1)}% of Earth's surface, peaking at ${fmt(app.display[k.peak], dg(app.display[k.peak]))} near ${app.gazetteer.coords([plon, plat])}</span></span>
        <span class="hs-val">${fmt(k.mean, dg(k.mean))}<small>${unitLabel()} per decade</small></span>
      </button>`;
      li.querySelector("button").addEventListener("click", () => {
        selectCluster(k);
        $("map-section").scrollIntoView({ behavior: calm.matches ? "auto" : "smooth" });
      });
      return li;
    }));
  }
  const opposite = ups.length && downs.length;
  $("hotspot-note").textContent = opposite
    ? `Connected regions where the trend is robust, ranked by size times strength. Both directions appear: ${meta.words.noun} in some places, ${meta.words.antiNoun} in others.`
    : `Connected regions where the trend is robust, ranked by size times strength.`;
}

const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);

// ---------------------------------------------------------------- place panel
function selectionGeometry(sel) {
  if (sel.type === "cell") return boxPolygon(app.g.bounds(sel.cell));
  if (sel.type === "box") return boxPolygon(sel.box);
  if (sel.type === "country") return sel.outline;
  if (sel.type === "cluster") return { type: "MultiPolygon", coordinates: sel.cells.map((c) => [app.map.state.rings[c]]) };
  return null;
}

/** Work out which tiles a named selection covers on the current grid. */
function resolveSelection() {
  const { g, state: s } = app;
  let { sel } = s;
  if (sel.type === "country") {
    const outline = app.gazetteer.country(sel.name) ?? app.gazetteer.country(`the ${sel.name}`);
    if (!outline) sel = { type: "globe" };
    else {
      const [[x0, y0], [x1, y1]] = d3.geoBounds(outline);
      const near = ([lon, lat]) => lat >= y0 && lat <= y1 && (x0 <= x1 ? lon >= x0 && lon <= x1 : lon >= x0 || lon <= x1);
      const centroid = d3.geoCentroid(outline);
      const cells = d3.range(g.size).filter((c) => near(g.center(c)) && d3.geoContains(outline, g.center(c)));
      sel = { ...sel, outline, centroid, cells: cells.length ? cells : [g.cellAt(...centroid)] };
    }
  }
  if (sel.type === "cluster" && !sel.cells) {
    const k = app.clusters.find((q) => q.cells.includes(sel.peak));
    sel = k ? { type: "cluster", peak: sel.peak, cells: k.cells, name: clusterName(k), centroid: k.centroid } : { type: "globe" };
  }
  if (sel.type === "box" && !cellsInBox(sel.box).length) sel = { type: "globe" };
  s.sel = sel;
  app.map.setSelection(selectionGeometry(sel));
}

const centreOf = (sel) => (sel.type === "cell" ? app.g.center(sel.cell)
  : sel.type === "box" ? [(sel.box[0] + sel.box[2]) / 2, (sel.box[1] + sel.box[3]) / 2]
  : sel.centroid ?? null);

function select(sel) {
  app.state.sel = sel;
  resolveSelection();
  const center = centreOf(app.state.sel);
  if (center && currentView() === "globe") turnGlobeTo(center);
  renderPlace({ animate: true });
  writeHash();
}

function renderPlace({ animate = false } = {}) {
  const { meta, g, state: s } = app;
  const sel = s.sel;
  const series = selectionSeries();
  const { ys, vs } = windowSlice(series.years, series.values);
  const windowMean = d3.mean(vs.filter((v) => v === v));
  const rel = s.units === "rel";
  const dispAll = toDisplay(series.values, windowMean);
  const disp = toDisplay(vs, windowMean);
  const fit = trend(ys, disp);
  const cp = pettitt(ys, disp);

  let name, coords = "";
  if (sel.type === "cell") {
    name = placeName(sel.cell);
    const [x0, y0, x1, y1] = g.bounds(sel.cell);
    const inside = (app.cities ?? []).filter((p) => g.cellAt(p.lon, p.lat) === sel.cell).map((p) => p.name);
    coords = `${app.gazetteer.coords(g.center(sel.cell))}, a ${Math.abs(x1 - x0)}° × ${Math.abs(y1 - y0)}° tile${inside.length ? ` that includes ${inside.join(" and ")}` : ""}`;
  } else if (sel.type === "country") {
    name = sel.name;
    coords = `${series.cells.length} ${series.cells.length === 1 ? "tile" : "tiles"}, averaged by area`;
  } else if (sel.type === "box") {
    const [x0, y0, x1, y1] = sel.box;
    const { label, more } = describeCells(series.cells);
    name = label;
    coords = `${app.gazetteer.coords([x0, y0])} to ${app.gazetteer.coords([x1, y1])}, ${series.cells.length} tiles${more ? `, plus ${more} more ${more === 1 ? "place" : "places"}` : ""}`;
  } else if (sel.type === "cluster") {
    name = sel.name;
    coords = `A region of robust change, ${series.cells.length} connected tiles`;
  } else {
    name = "Global average";
    coords = "Average of every tile with data, weighted by area";
  }
  $("place-name").textContent = cap(name);
  $("place-coords").textContent = coords;
  $("reset-place").hidden = sel.type === "globe";

  const slope10 = fit.slope * 10;
  const verdict = $("place-verdict");
  if (!(fit.slope === fit.slope)) {
    verdict.textContent = `Too few years with data between ${s.start} and ${s.end} to estimate a trend here.`;
  } else {
    const sig = fit.p < 0.05;
    const dir = slope10 > 0 ? meta.words.rise : meta.words.fall;
    verdict.innerHTML = sig
      ? `<b>${fmt(slope10, dg(slope10))}${perDecade()}</b><br>It ${dir}, and the trend is unlikely to be noise.`
      : `<b>${fmt(slope10, dg(slope10))}${perDecade()}</b><br>No robust trend: a slope this size could arise by chance (p = ${fit.p.toFixed(2)}).`;
  }

  const stripeScale = makeScale(meta.palette, niceStep(dispAll.map((v) => v - (rel ? 0 : windowMean))));
  seriesChart($("place-chart"), {
    years: series.years, values: dispAll, start: s.start, end: s.end,
    fit, changePoint: cp, windowMean: rel ? 0 : windowMean, units: rel ? "% of mean" : meta.units,
    stripe: stripeScale.color,
    animate: animate && !calm.matches,
  });

  const rows = [];
  if (fit.slope === fit.slope) {
    rows.push(["Trend per decade, 95% range", `${fmt(fit.lower * 10, dg(fit.lower * 10))} to ${fmt(fit.upper * 10, dg(fit.upper * 10))}`]);
    rows.push([`Change over ${s.end - s.start} years`, `${fmt(fit.slope * (s.end - s.start), dg(fit.slope * (s.end - s.start)))} ${unitLabel()}`]);
    rows.push(["Mann–Kendall τ", fit.tau.toFixed(2)]);
    rows.push(["p-value, persistence-corrected", fit.p < 0.001 ? "< 0.001" : fit.p.toFixed(3)]);
    rows.push(["Effective number of years", effectiveYears(fit)]);
    if (rel === false && meta.relativeUnits && windowMean > REL_MIN_MEAN) {
      rows.push(["Relative trend", `${fmt((slope10 / windowMean) * 100, 1)}% per decade`]);
    }
  }
  if (cp) {
    rows.push(["Largest shift (Pettitt)", cp.p < 0.05
      ? `after ${cp.lastBefore}, ${fmt(cp.after - cp.before, dg(cp.after - cp.before))} ${unitLabel()}`
      : `none detected (p = ${cp.p.toFixed(2)})`]);
  }
  rows.push(["Mean over the window", `${windowMean.toFixed(2)} ${meta.units}`]);
  if (sel.type === "cell") {
    rows.push(["Robust on the map", robust(sel.cell) ? "Yes" : `No, needs p ≤ ${app.threshold.toPrecision(2)}`]);
  }
  rows.push(["Years with data", `${vs.filter((v) => v === v).length} of ${ys.length}`]);
  $("place-stats").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
  $("download").disabled = false;
  app.lastSeries = { name, years: series.years, values: series.values, fit, units: meta.units };
  app.explain = {
    years: ys, values: disp, fit, name: `${meta.name} for ${sel.type === "globe" ? "the whole globe" : inText(name)}`,
    season: seasonPhrase(), units: unitLabel(), fieldP: app.field.p, threshold: app.threshold,
  };
  $("explain-for").textContent = `These four steps use the real numbers for ${sel.type === "globe" ? "the global average" : inText(name)}, ${s.start}–${s.end}. Pick another place and they redraw.`;
  renderExplainer($("explain"), app.explain, animateIfSeen($("explain")));
}

function downloadSeries() {
  const { meta, state: s } = app;
  const last = app.lastSeries;
  if (!last) return;
  const lines = [
    `# ${meta.product}: ${meta.title}${seasonPhrase()}`,
    `# Place: ${last.name}`,
    `# Units: ${meta.units}${meta.baseline ? ` (anomaly vs ${meta.baseline})` : ""}`,
    `# Sen's slope ${s.start}-${s.end}: ${(last.fit.slope * 10).toFixed(4)} ${meta.units}/decade, Mann-Kendall p = ${last.fit.p.toFixed(4)}`,
    `# Source: ${meta.landing}  Retrieved: ${meta.retrieved}`,
    "year,value",
    ...last.years.map((y, i) => `${y},${Number.isFinite(last.values[i]) ? last.values[i].toFixed(3) : ""}`),
  ];
  const blob = new Blob([lines.join("\n")], { type: "text/csv" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `drift-${meta.id}-${s.season}-${last.name.replace(/[^a-z0-9]+/gi, "-").toLowerCase()}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------------------------------------------------------------- record
function renderRecord({ animate = false } = {}) {
  const { meta, state: s } = app;
  const { years, values, mean } = globalFit();
  const arr = Array.from(values);
  const color = makeScale(meta.palette, niceStep(arr.map((v) => v - mean))).color;
  const first = years.find((_, i) => arr[i] === arr[i]);
  $("record-sub").textContent =
    `Global mean ${meta.name}${seasonPhrase()} every year from ${first} to ${years[years.length - 1]}, ` +
    `coloured by how far it sat from the ${s.start}–${s.end} average. ${meta.palette === "temperature" ? "Warmer years run red" : "Wetter years run teal"}.`;
  renderStripes($("stripes"), $("stripes-read"), {
    years, values: arr, mean, color, start: s.start, end: s.end, units: meta.units, digits: 2,
  }, { animate: animate || animateIfSeen($("stripes")) });

}

// ---------------------------------------------------------------- timeline
function renderTimeline() {
  const { meta, state: s } = app;
  const { years, values } = globalFit();
  const arr = Array.from(values);
  const mean = d3.mean(windowSlice(years, arr).vs.filter((v) => v === v));
  const stripe = makeScale(meta.palette, niceStep(arr.map((v) => v - mean))).color;
  $("timeline-label").textContent =
    `Global mean ${meta.name}${seasonPhrase()}, ${years[0]}–${years[years.length - 1]}. Drag the window to change the period. Years with data over less than 80% of the globe are left out.`;
  app.timelineMarker = timeline($("timeline"), {
    years, values: arr, mean, stripe, start: s.start, end: s.end, minSpan: MIN_SPAN,
  }, ([a, b]) => {
    s.start = a; s.end = b;
    fillYearSelects();
    compute();
  });
  if (app.state.mode === "year") app.timelineMarker(app.state.year);
}

// ---------------------------------------------------------------- sources
function renderSources() {
  const m = app.meta;
  $("sources").innerHTML = app.catalog.datasets.map((d) => d.id === m.id ? `
    <div class="source">
      <p><strong>${m.product}</strong>, ${m.institution}. ${m.title} in ${m.units}${m.baseline ? `, relative to ${m.baseline}` : ""}; ${m.resolution}.</p>
      <p>Monthly fields from ${m.firstMonth} to ${m.lastMonth}, reduced to annual and seasonal means. Seasons need every month present; annual means need at least ${m.seasons.annual.minMonths} of 12 months.</p>
      <p>${m.citation} <a href="${m.landing}">Open the data source</a>.</p>
    </div>` : "").join("");
  $("build-info").textContent = `Data retrieved ${new Date(m.retrieved).toUTCString().replace(/:\d\d GMT/, " UTC")}.`;
}

// ---------------------------------------------------------------- map and globe
const currentView = () => document.querySelector('input[name="view"]:checked').value;
const phone = matchMedia("(max-width: 700px)");

function setView(view, options) {
  document.querySelector(`input[name="view"][value="${view}"]`).checked = true;
  $("map-wrap").dataset.view = view;
  $("tip").hidden = true;
  app.map.resize();
  app.map.setView(view, { center: centreOf(app.state.sel), ...options });
  if (app.field) renderAtlasHeading();
}

/** The first result opens as a globe, then unfolds into the map. */
function arrive() {
  if (app.arrived) return;
  app.arrived = true;
  const center = centreOf(app.state.sel);
  if (center) app.map.rotate([-center[0], -Math.max(-60, Math.min(60, center[1])), 0]);
  if (currentView() === "flat") setTimeout(() => currentView() === "flat" && app.map.setView("flat", { duration: 1500 }), calm.matches ? 0 : 350);
  if (app.anchor) $(app.anchor)?.scrollIntoView();
}

const IDLE_RESUME = 6000; // ms after the last touch before the globe spins again
let lastTouch = -Infinity;
function touchGlobe() { lastTouch = performance.now(); }

function turnGlobeTo([lon, lat]) {
  touchGlobe();
  const from = app.map.state.rotation.slice();
  const to = [-lon, -Math.max(-60, Math.min(60, lat)), 0];
  // Take the short way round.
  to[0] = from[0] + ((((to[0] - from[0]) % 360) + 540) % 360) - 180;
  if (calm.matches) { app.map.rotate(to); return; }
  const interp = d3.interpolate(from, to);
  const t0 = performance.now();
  const step = (now) => {
    const t = Math.min(1, (now - t0) / 900);
    if (currentView() !== "globe") return;
    app.map.rotate(interp(d3.easeCubicInOut(t)));
    touchGlobe();
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

function startSpin() {
  if (calm.matches) return;
  let visible = true, last = performance.now();
  new IntersectionObserver((entries) => { visible = entries.at(-1).isIntersecting; }).observe($("map"));
  const tick = (now) => {
    const dt = Math.min(64, now - last);
    last = now;
    const idle = now - lastTouch > IDLE_RESUME && app.state.sel.type === "globe" && app.state.mode === "trend";
    if (idle && visible && currentView() === "globe" && !document.hidden && !app.map.isBusy() && app.field) {
      const r = app.map.state.rotation;
      app.map.rotate([r[0] + dt * 0.006, r[1], 0]);
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

async function copyLink() {
  const button = $("copy-link");
  writeHash();
  try {
    await navigator.clipboard.writeText(location.href);
    button.textContent = "Link copied";
  } catch {
    button.textContent = "Copy it from the address bar";
  }
  setTimeout(() => { button.textContent = "Copy link"; }, 2400);
}

// ---------------------------------------------------------------- hover
function cellTip(c) {
  const name = `<b>${cap(placeName(c))}</b>`;
  const where = app.gazetteer.coords(app.g.center(c));
  if (app.state.mode === "year") {
    const t = app.state.year - app.meta.seasons[app.state.season].firstYear;
    const v = yearValue(c, t);
    return v === v
      ? `${name}<br>${fmt(v, dg(v))} ${unitLabel() === "%" ? "%" : unitLabel()} vs ${app.state.start}–${app.state.end} mean<small>${app.state.year}, ${where}</small>`
      : `${name}<small>No data in ${app.state.year}</small>`;
  }
  const v = app.display?.[c];
  return v === v
    ? `${name}<br>${fmt(v, dg(v))}${perDecade()}<small>${robust(c) ? "Robust trend" : "Not robust"}, ${where}</small>`
    : `${name}<small>Not enough data in this window</small>`;
}

function placeTip(ll, pt) {
  const tip = $("tip");
  if (!ll || !app.field) { tip.hidden = true; app.map.setHover(null); return; }
  const c = app.g.cellAt(ll[0], ll[1]);
  if (c < 0) { tip.hidden = true; return; }
  app.map.setHover(boxPolygon(app.g.bounds(c)));
  tip.innerHTML = cellTip(c);
  tip.hidden = false;
  const wrap = tip.parentElement.getBoundingClientRect();
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.min(wrap.width - w - 4, Math.max(4, pt[0] + 14))}px`;
  tip.style.top = `${pt[1] + h + 24 > wrap.height ? pt[1] - h - 12 : pt[1] + 16}px`;
}

function bindMap() {
  app.map.on("hover", placeTip);
  app.map.on("select", (ll) => {
    touchGlobe();
    const c = app.g?.cellAt(ll[0], ll[1]);
    if (c >= 0 && app.field) select({ type: "cell", cell: c });
  });
  app.map.on("region", (box) => app.field && select({ type: "box", box }));
  app.map.on("rotate", touchGlobe);
  // The arrow keys walk from tile to tile.
  $("map").addEventListener("keydown", (e) => {
    const step = { ArrowRight: [0, 1], ArrowLeft: [0, -1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (e.key === "Escape" && app.field) { select({ type: "globe" }); return; }
    if (!step || !app.field) return;
    e.preventDefault();
    const { g } = app, center = centreOf(app.state.sel) ?? [0, 0], from = g.cellAt(center[0], center[1]);
    const row = Math.max(0, Math.min(g.nLat - 1, Math.floor(from / g.nLon) + step[0])), col = (((from % g.nLon) + step[1]) + g.nLon) % g.nLon;
    select({ type: "cell", cell: row * g.nLon + col });
  });
}

// ---------------------------------------------------------------- boot
const makeWorker = () => new Worker(new URL("./worker.js", import.meta.url), { type: "module" });

// Apply the URL's state without reloading: used by case links and edited URLs.
async function applyHash() {
  if (!app.meta) return;
  const s = app.state;
  // Links inside the page, such as #method, are not a new view.
  if (!/[#&]d=/.test(location.hash)) return;
  s.sel = { type: "globe" }; s.units = "abs"; s.robustOnly = true; s.mode = "trend"; s.view = null;
  readHash();
  app.caseId = showCases();
  if (!app.catalog.datasets.some((d) => d.id === s.ds)) s.ds = app.meta.id;
  const dsSel = $("dataset");
  for (const o of dsSel.options) o.toggleAttribute("selected", o.value === s.ds);
  dsSel.value = s.ds;
  $("robust-only").checked = s.robustOnly;
  document.querySelector(`input[name="mode"][value="${s.mode}"]`).checked = true;
  stopPlaying();
  app.timelineMarker?.(null);
  const view = s.view ?? (phone.matches ? "globe" : "flat");
  if (view !== currentView()) setView(view);
  await switchDataset(s.ds, true).catch((error) => showError(error.message));
  if (currentView() === "globe" && centreOf(s.sel)) turnGlobeTo(centreOf(s.sel));
}

async function boot() {
  // A link to part of the page (atlas.html#method) scrolls once it is drawn.
  if (/^#[a-z-]+$/.test(location.hash)) app.anchor = location.hash.slice(1);
  readHash();
  app.caseId = showCases();
  const threads = Math.max(1, Math.min(6, (navigator.hardwareConcurrency || 4) - 1));
  app.workers = Array.from({ length: threads }, makeWorker);
  const view = app.state.view ?? (phone.matches ? "globe" : "flat");
  document.querySelector(`input[name="view"][value="${view}"]`).checked = true;
  document.querySelector(`input[name="mode"][value="${app.state.mode}"]`).checked = true;
  $("map-wrap").dataset.view = view;
  app.map = createMap($("map"), { mode: "globe" });
  app.map.setTheme(mapTheme());
  addEventListener("themechange", applyTheme);
  enhanceSegmented($("dataset"), { label: "Variable" });
  enhanceSegmented($("season"), { label: "Season", native: "(max-width: 700px)" });
  for (const id of ["start", "end"]) enhanceSelect($(id), { columns: 6, label: $(id).closest(".pick").dataset.label });
  bindControls();
  bindMap();
  setupReveals();
  createSearch($("find"), {
    onChoose(p) {
      if (!app.field) return;
      select(p.type === "country" ? { type: "country", name: p.name } : { type: "cell", cell: app.g.cellAt(p.lon, p.lat) });
      if (phone.matches) $("place-name").scrollIntoView({ block: "center", behavior: calm.matches ? "auto" : "smooth" });
    },
  });

  try {
    const [catalog, world] = await Promise.all([loadCatalog(), loadWorld()]);
    app.catalog = catalog;
    if (!catalog.datasets.length) throw new Error("the data catalog is empty.");
    app.map.setBasemap(topojson.feature(world, world.objects.land), topojson.mesh(world, world.objects.countries, (a, b) => a !== b));
    app.gazetteer = createGazetteer(topojson.feature(world, world.objects.countries));

    $("dataset").replaceChildren(...catalog.datasets.map((d) => option(d.id, cap(d.name.replace("surface ", "")), false)));
    const ds = catalog.datasets.some((d) => d.id === app.state.ds) ? app.state.ds : catalog.datasets[0].id;
    $("dataset").value = ds;
    $("robust-only").checked = app.state.robustOnly;
    await switchDataset(ds, true);
    startSpin();
  } catch (error) {
    showError(error.message);
    return;
  }
  loadPlaces().then((places) => {
    app.cities = places.filter((p) => p.type === "city");
    if (app.field && app.state.sel.type === "cell") renderPlace();
  }).catch(() => {}); // the atlas works without city names

  // State changes made in the app use replaceState, so this fires only for a
  // followed link (a case file) or an edited URL. Apply it in place.
  addEventListener("hashchange", applyHash);
  addEventListener("caseclosed", () => { app.caseId = null; });

  let resizeTimer, width = innerWidth;
  addEventListener("resize", () => {
    if (innerWidth === width) return; // a phone hiding its address bar
    width = innerWidth;
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => { if (app.field) { renderPlace(); renderPatterns(); renderTimeline(); } }, 150);
  });
}

boot();
