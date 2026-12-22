// Builds the small data file behind the home page story and the case file
// pictures, from the same yearly grids and with the same statistics code as
// the atlas. Run it after scripts/build_data.py:  npm run story
//
// Writes web/data/story.json, web/data/story.bin, web/data/places.json,
// web/assets/stripes.svg and web/assets/cases/*.svg. With --check it writes
// nothing and fails if the committed story data no longer matches the records.

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import vm from "node:vm";
import { trend, regionalSeries, fdrThreshold } from "../web/js/stats.js";
import { niceStep, makeScale, mix } from "../web/js/palette.js";
import { areaShares } from "../web/js/findings.js";
import { grid } from "../web/js/data.js";
import { CASES } from "../web/js/case-list.js";
import { CITIES } from "./cities.mjs";

const web = new URL("../web/", import.meta.url);
const read = (path) => readFileSync(new URL(path, web));
const Q = 0.1;
const CHECK = process.argv.includes("--check");
const write = (path, content) => CHECK || writeFileSync(new URL(path, web), content);

// The browser builds of D3 and TopoJSON, loaded the way a page would.
const page = {};
page.globalThis = page.self = page.window = page;
vm.createContext(page);
for (const file of ["vendor/d3.min.js", "vendor/topojson.min.js"]) vm.runInContext(read(file).toString(), page);
globalThis.d3 = page.d3;
globalThis.topojson = page.topojson;
const { createGazetteer, fullName } = await import("../web/js/places.js");
const { d3, topojson } = page;

const world = JSON.parse(read("data/world-110m.json"));
const land = topojson.feature(world, world.objects.land);
const gazetteer = createGazetteer(topojson.feature(world, world.objects.countries));

const loaded = new Map();
function load(id, season) {
  const key = `${id}/${season}`;
  if (!loaded.has(key)) {
    const meta = JSON.parse(read(`data/${id}/meta.json`));
    const buf = read(`data/${id}/${meta.seasons[season].file}`);
    const cube = new Int16Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length));
    loaded.set(key, { meta, cube, g: grid(meta), s: meta.seasons[season] });
  }
  return loaded.get(key);
}

/** Trend per decade and p-value for every cell, as the atlas computes them. */
function field({ meta, cube, g, s }, start, end) {
  const n = end - start + 1, slope = new Float32Array(g.size).fill(NaN), p = new Float32Array(g.size).fill(NaN);
  const years = Array.from({ length: n }, (_, i) => start + i), v = new Float64Array(n), scratch = new Float64Array((n * (n - 1)) / 2);
  for (let c = 0; c < g.size; c++) {
    let k = 0;
    for (let t = 0; t < n; t++) {
      const raw = cube[(start - s.firstYear + t) * g.size + c];
      v[t] = raw === meta.fill ? NaN : raw * meta.scale;
      if (raw !== meta.fill) k++;
    }
    if (k < Math.max(10, Math.ceil(n * 0.7))) continue;
    const r = trend(years, v, {}, scratch);
    if (r.slope === r.slope) { slope[c] = r.slope * 10; p[c] = r.p; }
  }
  return { slope, p, threshold: fdrThreshold(p, Q) };
}

/** Yearly area-weighted mean of a set of cells, and its trend over a window. */
function region({ meta, cube, g, s }, cells, start, end) {
  const years = s.lastYear - s.firstYear + 1;
  const series = Array.from(regionalSeries(cube, years, cells, meta.lat, g.nLon, meta.fill, meta.scale));
  const from = start - s.firstYear, to = end - s.firstYear + 1;
  const fit = trend(Array.from({ length: to - from }, (_, i) => start + i), series.slice(from, to));
  return { series, fit };
}
const box = (g, [x0, y0, x1, y1]) => Array.from({ length: g.size }, (_, c) => c).filter((c) => {
  const [lon, lat] = g.center(c);
  return lon >= x0 && lon <= x1 && lat >= y0 && lat <= y1;
});

// ------------------------------------------------------------ the story grid
const START = 1981, END = 2025, FIRST = 1900;
const temp = load("gistemp", "annual"), { meta, cube, g } = temp, N = g.size;
const all = Array.from({ length: N }, (_, c) => c);
const weights = Float64Array.from(all, (c) => g.weight(c));
const now = field(temp, START, END);
const scale = makeScale("temperature", niceStep(now.slope, weights));
const globe = region(temp, all, START, END);
const shares = areaShares(now, g, now.threshold);

// Decade means against 1951–1980, packed as one byte per cell (255 = no data).
const spans = [...Array.from({ length: 12 }, (_, i) => [FIRST + i * 10, FIRST + 9 + i * 10]), [END - 9, END]];
const decades = new Uint8Array(N * spans.length);
const decadeFacts = spans.map(([a, b], k) => {
  let covered = 0, warmer = 0, total = 0, sum = 0;
  for (let c = 0; c < N; c++) {
    let acc = 0, n = 0;
    for (let y = a; y <= b; y++) {
      const raw = cube[(y - FIRST) * N + c];
      if (raw !== meta.fill) { acc += raw * meta.scale; n++; }
    }
    const v = n >= 5 ? acc / n : NaN;
    total += weights[c];
    decades[k * N + c] = v === v ? Math.max(0, Math.min(254, Math.round(((v + 4) / 8) * 254))) : 255;
    if (v === v) { covered += weights[c]; sum += v * weights[c]; if (v > 0) warmer += weights[c]; }
  }
  return { from: a, to: b, measured: +(covered / total).toFixed(3), warmer: +(warmer / covered).toFixed(3), mean: +(sum / covered).toFixed(2) };
});

// Coastlines as separate line segments, in hundredths of a degree.
const rings = (land.features ?? [land]).flatMap((f) => (f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates)).flat();
const segments = [];
for (const r of rings) {
  for (let i = 1; i < r.length; i++) {
    const [x0, y0] = r[i - 1], [x1, y1] = r[i];
    if ((Math.abs(x0) > 179.9 && Math.abs(x1) > 179.9) || y0 < -89 || y1 < -89 || Math.abs(x0 - x1) > 180) continue;
    segments.push(x0, y0, x1, y1);
  }
}
const coast = Int16Array.from(segments, (v) => Math.round(v * 100));

const names = [], nameIndex = new Map();
const nameOf = Uint16Array.from(all, (c) => {
  const n = gazetteer.name(g.center(c));
  if (!nameIndex.has(n)) { nameIndex.set(n, names.length); names.push(n); }
  return nameIndex.get(n);
});

const slope = Int16Array.from(now.slope, (v) => (v === v ? Math.round(v * 1000) : -32768));
const robust = Uint8Array.from(now.p, (p) => +(p <= now.threshold));
const parts = { slope, name: nameOf, coast, robust, decades };
const layout = {};
let offset = 0;
for (const [key, a] of Object.entries(parts)) { layout[key] = [offset, a.length]; offset += a.byteLength; }
const packed = Buffer.concat(Object.values(parts).map((a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)));
write("data/story.bin", packed);

// ----------------------------------------------------------- places to search
const countries = topojson.feature(world, world.objects.countries).features.filter((f) => f.properties?.name);
const tilesIn = new Map();
all.forEach((c) => { const n = names[nameOf[c]]; tilesIn.set(n, [...(tilesIn.get(n) ?? []), c]); });
const RAD = Math.PI / 180;
const middle = (points) => {
  let x = 0, y = 0, z = 0;
  for (const [lon, lat] of points) { x += Math.cos(lat * RAD) * Math.cos(lon * RAD); y += Math.cos(lat * RAD) * Math.sin(lon * RAD); z += Math.sin(lat * RAD); }
  return [Math.atan2(y, x) / RAD, Math.atan2(z, Math.hypot(x, y)) / RAD].map((v) => +v.toFixed(1));
};
for (const city of CITIES) {
  const home = countries.find((f) => f.properties.name === city.country);
  if (!home) throw new Error(`${city.name}: no country called ${city.country}`);
  const km = Math.min(...(home.geometry.type === "Polygon" ? [home.geometry.coordinates] : home.geometry.coordinates).flat(2).map((pt) => d3.geoDistance(pt, [city.lon, city.lat]) * 6371));
  if (!d3.geoContains(home, [city.lon, city.lat]) && km > 120) throw new Error(`${city.name} is ${Math.round(km)} km from ${city.country}`);
}
// Singapore is too small for the 1:110m map, so it is only checked against its neighbour.
const cityRows = CITIES.map((c) => [c.name, c.name === "Singapore" ? "Singapore" : fullName(c.country), c.lon, c.lat]);
const countryRows = countries.map((f) => {
  const name = fullName(f.properties.name), tiles = tilesIn.get(name);
  return [name.replace(/^the /, ""), ...(tiles ? middle(tiles.map((c) => g.center(c))) : d3.geoCentroid(f).map((v) => +v.toFixed(1)))];
}).sort((a, b) => a[0].localeCompare(b[0], "en"));
write("data/places.json", `${JSON.stringify({ countries: countryRows, cities: cityRows })}\n`);

// ------------------------------------------------------------------ regions
const arctic = region(temp, box(g, [-180, 66, 180, 90]), START, END).fit;
const series = globe.series.map((v) => (v === v ? +v.toFixed(3) : null));
const yearly = makeScale("temperature", niceStep(series.map((v) => v ?? NaN)));
const warmest = series.indexOf(Math.max(...series.filter((v) => v !== null)));
const round = (v, d = 3) => +v.toFixed(d);

// --------------------------------------------------------------- case files
mkdirSync(new URL("assets/cases/", web), { recursive: true });
const W = 640, H = 480;
const cases = CASES.map((k) => {
  const q = new URLSearchParams(k.hash), [start, end] = q.get("y").split("-").map(Number);
  const area = q.get("p").slice(1).split(",").map(Number);
  const set = load(q.get("d"), q.get("s"));
  const fit = region(set, box(set.g, area), start, end).fit;
  const global = region(set, Array.from({ length: set.g.size }, (_, c) => c), start, end).fit;

  // An equal-area view centred on the region, wide enough to show what is around it.
  const lat = (area[1] + area[3]) / 2, polar = area[2] - area[0] >= 350;
  const projection = d3.geoAzimuthalEqualArea().rotate(polar ? [40, -90] : [-(area[0] + area[2]) / 2, -lat]).translate([W / 2, H / 2]).clipExtent([[0, 0], [W, H]]).precision(0.3);
  const corners = polar ? [[-40, area[1]], [140, area[1]], [50, area[1]], [-130, area[1]]] : [[area[0], area[1]], [area[2], area[1]], [area[0], area[3]], [area[2], area[3]]];
  projection.scale(100);
  const px = corners.map((c) => projection(c)), wide = Math.max(...px.map((c) => Math.abs(c[0] - W / 2))), tall = Math.max(...px.map((c) => Math.abs(c[1] - H / 2)));
  projection.scale(100 * Math.min((W / 2) / (wide * 1.55), (H / 2) / (tall * 1.5)));
  const path = d3.geoPath(projection), f = field(set, start, end), w = Float64Array.from({ length: set.g.size }, (_, c) => set.g.weight(c));
  const colour = makeScale(set.meta.palette, niceStep(f.slope, w)), fills = new Map(), centre = projection.invert([W / 2, H / 2]);
  const dx = set.g.dLon / 2, dy = set.g.dLat / 2;
  const at = (lon, la) => projection([lon, Math.max(-89.99, Math.min(89.99, la))]).map((n) => Math.round(n * 2));
  const fillOf = (c) => {
    const v = f.slope[c], [lon, la] = set.g.center(c);
    if (!(v === v) || d3.geoDistance([lon, la], centre) > 1.5) return null;
    const [x, y] = projection([lon, la]);
    if (x < -60 || x > W + 60 || y < -60 || y > H + 60) return null;
    return f.p[c] <= f.threshold ? colour.color(v) : mix(colour.color(v), "#f6f9fa", 0.72);
  };
  // Neighbouring cells of one colour share a shape, drawn with relative moves.
  for (let row = 0; row < set.g.nLat; row++) {
    for (let j = 0; j < set.g.nLon;) {
      const fill = fillOf(row * set.g.nLon + j), from = j++;
      if (!fill) continue;
      while (j < set.g.nLon && fillOf(row * set.g.nLon + j) === fill) j++;
      const la = set.meta.lat[row], edge = Array.from({ length: j - from + 1 }, (_, i) => set.meta.lon[from] - dx + i * set.g.dLon);
      const pts = [...edge.map((lon) => at(lon, la + dy)), ...edge.reverse().map((lon) => at(lon, la - dy))];
      let d = `M${pts[0]}l`;
      for (let i = 1; i < pts.length; i++) {
        const [mx, my] = [pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]];
        if (mx || my) d += `${mx < 0 || i === 1 ? "" : " "}${mx}${my < 0 ? "" : " "}${my}`;
      }
      fills.set(fill, `${fills.get(fill) ?? ""}${d}z`);
    }
  }
  const outline = polar
    ? { type: "LineString", coordinates: Array.from({ length: 121 }, (_, i) => [-180 + i * 3, area[1]]) }
    : { type: "LineString", coordinates: [...d3.range(area[0], area[2], 1).map((x) => [x, area[1]]), ...d3.range(area[1], area[3], 1).map((y) => [area[2], y]), ...d3.range(area[2], area[0], -1).map((x) => [x, area[3]]), ...d3.range(area[3], area[1], -1).map((y) => [area[0], y]), [area[0], area[1]]] };
  const tidy = (d) => (d ?? "").replace(/\d+\.\d+/g, (n) => (+n).toFixed(1));
  write(`assets/cases/${k.id}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}"><path fill="#c3d0d6" d="M0 0h${W}v${H}H0z"/><g transform="scale(.5)" stroke-width="1.2">${[...fills].map(([c, d]) => `<path fill="${c}" stroke="${c}" d="${d}"/>`).join("")}</g><path fill="none" stroke="#04213f" stroke-opacity=".8" stroke-width="1.6" stroke-linejoin="round" d="${tidy(path(land))}"/><path fill="none" stroke="#fff" stroke-width="7" d="${tidy(path(outline))}"/><path fill="none" stroke="#04213f" stroke-width="3" d="${tidy(path(outline))}"/></svg>\n`);
  // For a single season, the same region over the whole year.
  const yearly = q.get("s") === "annual" ? null : load(q.get("d"), "annual");
  const whole = yearly && region(yearly, box(yearly.g, area), start, Math.min(end, yearly.s.lastYear)).fit;
  return { id: k.id, whole: whole && { slope: round(whole.slope * 10, 4), p: round(whole.p, 4) }, slope: round(fit.slope * 10, 4), p: round(fit.p, 4), global: round(global.slope * 10, 4), units: set.meta.units, start, end };
});

// ------------------------------------------------------------------ outputs
write("assets/stripes.svg", `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${series.length} 1" preserveAspectRatio="none" shape-rendering="crispEdges">${series.map((v, i) => `<path fill="${v === null ? "#c3d0d6" : yearly.color(v)}" d="M${i} 0h1.02v1h-1.02z"/>`).join("")}</svg>\n`);
const story = {
  about: "Built by scripts/build_story.mjs from data/gistemp. Do not edit by hand.",
  retrieved: meta.retrieved, start: START, end: END, firstYear: FIRST,
  grid: { nLat: g.nLat, nLon: g.nLon }, layout, step: scale.step, yearStep: yearly.step,
  facts: {
    cells: N, tested: now.slope.filter((v) => v === v).length, robust: robust.reduce((a, b) => a + b, 0),
    warming: round(shares.up), cooling: round(shares.down), global: round(globe.fit.slope * 10, 4), arctic: round(arctic.slope * 10, 4),
    first: series[0], last: series.at(-1), warmest: { year: FIRST + warmest, value: series[warmest] },
  },
  decades: decadeFacts, series, cases, names,
};
write("data/story.json", `${JSON.stringify(story)}\n`);
console.log(story.facts, "\n", cases, `\n${names.length} place names, ${coast.length / 4} coast segments, story.bin ${offset} bytes`);

if (CHECK) {
  // Rounding may differ in the last digit from one machine to another.
  const differs = (a, b, at) => {
    if (typeof a === "number" && typeof b === "number") return Math.abs(a - b) > 0.0011 ? [`${at}: ${b} is now ${a}`] : [];
    if (a && b && typeof a === "object" && typeof b === "object") return [...new Set([...Object.keys(a), ...Object.keys(b)])].flatMap((k) => differs(a[k], b[k], `${at}.${k}`));
    return a === b ? [] : [`${at}: ${b} is now ${a}`];
  };
  const problems = differs(JSON.parse(JSON.stringify(story)), JSON.parse(read("data/story.json")), "story");
  const saved = read("data/story.bin"), values = (buf, key) => new parts[key].constructor(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length), ...layout[key]);
  if (saved.length !== packed.length) problems.push(`story.bin: ${saved.length} bytes, expected ${packed.length}`);
  else for (const key of Object.keys(parts)) { const old = values(saved, key), off = parts[key].filter((v, i) => Math.abs(v - old[i]) > 1).length; if (off) problems.push(`story.bin ${key}: ${off} values differ`); }
  if (problems.length) { console.error(problems.slice(0, 20).join("\n")); process.exit(1); }
  console.log("Story data matches the records.");
}
