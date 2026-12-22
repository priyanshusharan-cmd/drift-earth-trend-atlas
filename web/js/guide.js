// Field guide figures. Eleven of the twelve are drawn from the same NASA
// records as the atlas; the false discovery one uses made-up noise on purpose.
import { makeScale } from "./palette.js";
import { trend, pettitt, fdrThreshold, normalCdf } from "./stats.js";

const H = 250, M = { l: 40, r: 12, t: 16, b: 28 };
const DAYS = [31, 28.25, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const SEASONS = [["Dec–Feb", [-1, 0, 1]], ["Mar–May", [2, 3, 4]], ["Jun–Aug", [5, 6, 7]], ["Sep–Nov", [8, 9, 10]]];
const lin = (a, b, c, d) => (v) => c + ((v - a) / (b - a)) * (d - c);
const range = (a, b, step = 1) => Array.from({ length: Math.floor((b - a) / step + 1e-9) + 1 }, (_, i) => a + i * step);
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;
const signed = (v, d = 2) => `${v > 0 ? "+" : v < 0 ? "−" : ""}${Math.abs(v).toFixed(d)}`;
const line = (pts) => "M" + pts.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L");
const text = (x, y, s, extra = "") => `<text x="${x}" y="${y}" ${extra}>${s}</text>`;
const temperature = makeScale("temperature", 0.25).color;

/** Plot area with labelled horizontal rules and x labels. */
function axes(W, x, y, xs, ys, fmt = (v) => v) {
  return `<g class="gd-axis">${ys.map((v) => `<line x1="${M.l}" x2="${W - M.r}" y1="${y(v)}" y2="${y(v)}"/>${text(M.l - 8, y(v) + 4, fmt(v), 'text-anchor="end"')}`).join("")}${xs.map((v) => text(x(v), H - 8, v, 'text-anchor="middle"')).join("")}</g>`;
}
const dots = (years, vals, x, y) => years.map((yr, i) => `<circle class="gd-pop" style="--i:${i}" cx="${x(yr).toFixed(1)}" cy="${y(vals[i]).toFixed(1)}" r="3.2"/>`).join("");

/** Global mean temperature since 1981, the example used in several figures. */
function recent(D, W) {
  const from = 1981 - D.first, years = D.years.slice(from), vals = D.global.slice(from), fit = trend(years, vals);
  const x = lin(1980, 2026, M.l + 6, W - M.r), y = lin(0, 1.4, H - M.b, M.t);
  const at = (yr, slope = fit.slope) => { const xm = 2003, ym = fit.intercept + fit.slope * xm; return ym + slope * (yr - xm); };
  return { years, vals, fit, x, y, at, axes: axes(W, x, y, [1990, 2000, 2010, 2020], [0, 0.5, 1], (v) => signed(v, 1)) };
}

const FIGS = {
  anomaly(D, W) {
    const x = lin(D.first - 1, 2026, M.l, W - M.r), y = lin(-0.6, 1.4, H - M.b, M.t), w = Math.max(1, x(1) - x(0) - 0.6);
    return { svg: axes(W, x, y, [1900, 1950, 2000], [-0.5, 0, 0.5, 1], (v) => signed(v, 1)) +
      `<rect class="gd-wash" x="${x(1950.5)}" width="${x(1980.5) - x(1950.5)}" y="${M.t}" height="${H - M.b - M.t}"/>` + text(x(1965.5), M.t + 16, W < 420 ? "normal" : "1951–1980 is normal", 'text-anchor="middle"') +
      D.years.map((yr, i) => { const v = D.global[i], h = Math.abs(y(v) - y(0)); return `<rect class="gd-grow ${v < 0 ? "down" : ""}" style="--i:${i * 0.35};fill:${temperature(v)}" x="${(x(yr) - w / 2).toFixed(1)}" width="${w.toFixed(1)}" y="${Math.min(y(0), y(v)).toFixed(1)}" height="${h.toFixed(1)}"/>`; }).join(""),
      note: `Global surface temperature, 1900–2025, in °C from normal. ${D.years.at(-1)} was ${signed(D.global.at(-1))} °C.` };
  },
  precip(D, W) {
    const by = (id) => { const p = D.point(id).monthly.PRECTOTCORR; return DAYS.map((_, m) => mean(p.filter((v, i) => i % 12 === m && v != null))); };
    const a = by("india"), b = by("sahara"), top = Math.ceil(Math.max(...a)), x = lin(0, 12, M.l + 4, W - M.r), y = lin(0, top, H - M.b, M.t), w = (x(1) - x(0)) * 0.36;
    return { svg: axes(W, x, y, [], range(0, top, top > 6 ? 2 : 1)) + a.map((v, m) => `<rect class="gd-grow gd-wet" style="--i:${m * 3}" x="${x(m) + w * 0.3}" width="${w}" y="${y(v)}" height="${y(0) - y(v)}"/><rect class="gd-grow gd-dry" style="--i:${m * 3 + 2}" x="${x(m) + w * 1.35}" width="${w}" y="${Math.min(y(b[m]), y(0) - 1)}" height="${Math.max(1, y(0) - y(b[m]))}"/><g class="gd-axis">${text(x(m + 0.5), H - 8, "JFMAMJJASOND"[m], 'text-anchor="middle"')}</g>`).join(""),
      note: "Average millimetres per day in each month, 1984–2024. <span><i class='gd-key gd-wet'></i>Northern India</span> <span><i class='gd-key gd-dry'></i>Central Sahara</span>" };
  },
  seasons(D, W) {
    const p = D.point("arctic").monthly.T2M, rows = SEASONS.map(([label, months]) => {
      const years = [], vals = [];
      for (let yr = 0; yr < p.length / 12; yr++) { const v = months.map((m) => p[yr * 12 + m]); if (v.every((q) => q != null)) { years.push(yr); vals.push(v.reduce((s, q, i) => s + q * DAYS[(months[i] + 12) % 12], 0) / months.reduce((s, m) => s + DAYS[(m + 12) % 12], 0)); } }
      return { label, v: trend(years, vals).slope * 10 };
    });
    const x = lin(Math.min(0, ...rows.map((r) => r.v)), Math.max(0.4, ...rows.map((r) => r.v)), 150, W - 60), h = (H - 24) / 4;
    return { svg: rows.map((r, i) => `${text(80, 12 + h * i + h / 2 + 5, r.label, 'text-anchor="end" class="gd-name"')}<rect class="gd-wide ${r.v < 0 ? "left" : ""}" style="--i:${i * 8};fill:${temperature(r.v * 1.5)}" x="${Math.min(x(0), x(r.v))}" y="${12 + h * i + 7}" width="${Math.max(2, Math.abs(x(r.v) - x(0)))}" height="${h - 14}"/>${text(Math.max(x(0), x(r.v)) + 10, 12 + h * i + h / 2 + 5, signed(r.v), 'class="gd-num"')}`).join("") + `<g class="gd-axis"><line class="gd-zero" x1="${x(0)}" x2="${x(0)}" y1="8" y2="${H - 8}"/></g>`,
      note: "Arctic Alaska, trend for each season in °C per decade, 1984–2024." };
  },
  grid(D, W) {
    const s = H / 20, cols = Math.ceil(W / s), lon0 = 10 - 2 * Math.round(cols / 2), lat0 = 70, rowsN = 19, pick = [Math.round(cols / 2) + 4, 11];
    let out = "", chosen = 0;
    for (let r = 0; r <= rowsN; r++) for (let c = 0; c < cols; c++) {
      const v = D.slope(lon0 + c * 2 + 1, lat0 - r * 2 + 1);
      if (c === pick[0] && r === pick[1]) chosen = v;
      out += `<rect class="gd-tile" style="--i:${(c + r) * 1.6};fill:${v === v ? D.rate(v) : "var(--nodata)"}" x="${(c * s).toFixed(1)}" y="${(r * s).toFixed(1)}" width="${(s + 0.3).toFixed(1)}" height="${(s + 0.3).toFixed(1)}"/>`;
    }
    const coast = D.coast(lon0, lat0 + 2, s / 2, W, H);
    return { svg: `${out}<path class="gd-coast" d="${coast}"/><rect class="gd-pick" x="${pick[0] * s}" y="${pick[1] * s}" width="${s}" height="${s}"/>`,
      note: `Europe in 2° tiles, coloured by trend since 1981. The outlined tile: ${signed(chosen)} °C per decade.` };
  },
  trend(D, W) {
    const r = recent(D, W);
    return { svg: `${r.axes}<g class="gd-dots">${dots(r.years, r.vals, r.x, r.y)}</g><path class="gd-draw gd-thick" pathLength="1" d="${line([1981, 2025].map((v) => [r.x(v), r.y(r.at(v))]))}"/>`,
      note: `Global temperature since 1981, in °C from normal: ${signed(r.fit.slope * 10)} °C per decade underneath the bumps.` };
  },
  sen(D, W, state) {
    const n = 15, years = D.years.slice(-n), base = D.global.slice(-n), k = 12, vals = base.slice();
    const push = state.push ?? 0; vals[k] = base[k] + push;
    const sen = trend(years, vals), xm = mean(years), ym = mean(vals), ols = years.reduce((s, yr, i) => s + (yr - xm) * (vals[i] - ym), 0) / years.reduce((s, yr) => s + (yr - xm) ** 2, 0);
    const x = lin(years[0] - 0.6, years[n - 1] + 0.6, M.l, W - M.r), y = lin(-0.6, 1.8, H - M.b, M.t), mid = [...vals].sort((a, b) => a - b)[n >> 1], ends = [years[0], years[n - 1]];
    return { svg: axes(W, x, y, [2011, 2015, 2019, 2023], [-0.5, 0, 0.5, 1, 1.5], (v) => signed(v, 1)) +
      `<path class="gd-thin" d="${line(ends.map((v) => [x(v), y(ym + ols * (v - xm))]))}"/><path class="gd-thick" d="${line(ends.map((v) => [x(v), y(mid + sen.slope * (v - xm))]))}"/><g class="gd-dots">${vals.map((v, i) => `<circle cx="${x(years[i])}" cy="${y(v)}" r="${i === k ? 6 : 3.2}" ${i === k ? 'class="gd-odd"' : ""}/>`).join("")}</g>`,
      note: `<span><i class='gd-key gd-ink'></i>Sen’s slope ${signed(sen.slope * 10)}</span> <span><i class='gd-key gd-hot'></i>Ordinary fit ${signed(ols * 10)}</span> <span>°C per decade</span>`,
      control: { type: "range", label: `Pull ${years[k]} off course`, min: -1.4, max: 0.4, step: 0.05, value: push, set: (v) => { state.push = v; } } };
  },
  band(D, W) {
    const r = recent(D, W), e = [1981, 2025], up = e.map((v) => [r.x(v), r.y(r.at(v, r.fit.upper))]), lo = e.map((v) => [r.x(v), r.y(r.at(v, r.fit.lower))]).reverse();
    return { svg: `${r.axes}<path class="gd-band" d="${line([...up, ...lo])}Z"/><g class="gd-dots">${dots(r.years, r.vals, r.x, r.y)}</g><path class="gd-draw gd-thick" pathLength="1" d="${line(e.map((v) => [r.x(v), r.y(r.at(v))]))}"/>`,
      note: `The same record. Slopes from ${signed(r.fit.lower * 10)} to ${signed(r.fit.upper * 10)} °C per decade fit it well, so zero is ruled out.` };
  },
  pettitt(D, W) {
    const p = D.point("india").monthly.T2M, years = [], vals = [];
    for (let i = 0; i < p.length; i += 12) { years.push(1984 + i / 12); vals.push(p.slice(i, i + 12).reduce((s, v, m) => s + v * DAYS[m], 0) / 365.25); }
    const c = pettitt(years, vals), lo = Math.floor(Math.min(...vals)), hi = Math.ceil(Math.max(...vals)), x = lin(1983, 2025, M.l + 6, W - M.r), y = lin(lo, hi, H - M.b, M.t), cut = x((c.lastBefore + c.firstAfter) / 2);
    return { svg: `${axes(W, x, y, [1990, 2000, 2010, 2020], range(lo, hi), (v) => `${v}°`)}<g class="gd-dots">${dots(years, vals, x, y)}</g><line class="gd-dash" x1="${cut}" x2="${cut}" y1="${M.t}" y2="${H - M.b}"/><path class="gd-draw gd-thick" pathLength="1" d="M${x(1984)} ${y(c.before)}H${cut}"/><path class="gd-draw gd-thick" style="--i:14" pathLength="1" d="M${cut} ${y(c.after)}H${x(2024)}"/>`,
      note: `Northern India, yearly temperature in °C. The likeliest break is after ${c.lastBefore}: ${signed(c.after - c.before)} °C.` };
  },
  mk(D, W) {
    const { vals } = recent(D, W); let up = 0, down = 0;
    vals.forEach((a, i) => vals.slice(i + 1).forEach((b) => (b > a ? up++ : b < a ? down++ : 0)));
    const full = W - 70, row = (label, n, y, cls, i) => `${text(0, y, `${label}`, 'class="gd-name"')}<rect class="gd-wide ${cls}" style="--i:${i}" x="0" y="${y + 12}" width="${(n / (up + down)) * full}" height="46"/>${text((n / (up + down)) * full + 10, y + 41, n, 'class="gd-num"')}`;
    return { svg: row("Later year is warmer", up, 34, "gd-hot", 0) + row("Later year is cooler", down, 146, "gd-cold", 14),
      note: `Of the ${(vals.length * (vals.length - 1)) / 2} pairs of years from 1981 to 2025, ${up} rise and ${down} fall. Chance alone would split them about evenly.` };
  },
  pval(D, W, state) {
    const z = state.z ?? 1.96, p = 2 * (1 - normalCdf(z)), x = lin(-4, 4, 8, W - 8), y = lin(0, 0.42, H - M.b, M.t), pdf = (v) => Math.exp((-v * v) / 2) / Math.sqrt(2 * Math.PI);
    const area = (a, b) => `${line([[x(a), y(0)], ...range(a, b, (b - a) / 40).map((v) => [x(v), y(pdf(v))]), [x(b), y(0)]])}Z`, one = Math.round(1 / p);
    return { svg: `<g class="gd-axis"><line x1="8" x2="${W - 8}" y1="${y(0)}" y2="${y(0)}"/>${text(x(0), H - 8, "what chance usually gives", 'text-anchor="middle"')}</g>${z < 4 ? `<path class="gd-hot" d="${area(z, 4)}"/><path class="gd-hot" d="${area(-4, -z)}"/>` : ""}<path class="gd-line" d="${line(range(-4, 4, 0.1).map((v) => [x(v), y(pdf(v))]))}"/><line class="gd-dash" x1="${x(z)}" x2="${x(z)}" y1="${M.t}" y2="${y(0)}"/>${text(x(z) + (z > 2.4 ? -8 : 8), M.t + 12, "our result", `text-anchor="${z > 2.4 ? "end" : "start"}"`)}`,
      note: `p = ${p < 0.001 ? p.toFixed(4) : p.toFixed(p < 0.1 ? 3 : 2)}. Chance alone would do this ${one < 2 ? "most of the time" : `about 1 time in ${one.toLocaleString("en")}`}.`,
      control: { type: "range", label: "Move the result", min: 0, max: 3.6, step: 0.02, value: z, set: (v) => { state.z = v; } } };
  },
  acf(D, W) {
    const fit = trend(D.years, D.global), res = D.global.map((v, i) => v - fit.slope * (D.years[i] - 1962)), m = mean(res), dev = res.map((v) => v - m);
    const top = Math.ceil(Math.max(...dev.map(Math.abs)) * 5) / 5, x = lin(D.first - 1, 2026, M.l, W - M.r), y = lin(-top, top, H - M.b, M.t), w = Math.max(1, x(1) - x(0) - 0.6);
    return { svg: axes(W, x, y, [1900, 1950, 2000], [-0.2, 0, 0.2, 0.4].filter((v) => v < top), (v) => signed(v, 1)) + dev.map((v, i) => `<rect class="gd-grow ${v < 0 ? "down gd-cold" : "gd-hot"}" style="--i:${i * 0.35}" x="${x(D.years[i]) - w / 2}" width="${w}" y="${Math.min(y(0), y(v))}" height="${Math.abs(y(v) - y(0))}"/>`).join(""),
      note: `Global temperature with its trend removed. Years clump together, so ${fit.n} years count as only about ${Math.round(fit.nEff)}.` };
  },
  fdr(D, W, state) {
    const cols = 25, rows = 12, n = cols * rows, s = Math.min(W / cols, H / rows), left = (W - s * cols) / 2;
    state.p ??= Array.from({ length: n }, Math.random);
    const cut = state.control ? fdrThreshold(state.p, 0.1) : 0.05, hits = state.p.filter((p) => p <= cut).length;
    return { svg: state.p.map((p, i) => `<rect class="gd-tile ${p <= cut ? "gd-hot" : "gd-none"}" style="--i:${((i % cols) + Math.floor(i / cols)) * 1.2}" x="${(left + (i % cols) * s + 1).toFixed(1)}" y="${(Math.floor(i / cols) * s + 1).toFixed(1)}" width="${(s - 2).toFixed(1)}" height="${(s - 2).toFixed(1)}"/>`).join(""),
      note: `${n} places where nothing is changing. ${state.control ? "With control" : "At p < 0.05"}, ${hits === 1 ? "1 is a false alarm" : `${hits || "none"} are false alarms`}.`,
      control: { type: "buttons", items: [["Test again", () => { state.p = null; }], [state.control ? "Turn control off" : "Turn control on", () => { state.control = !state.control; }]] } };
  },
};

function mount(host, D) {
  const draw = FIGS[host.dataset.fig], state = {}, svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), note = document.createElement("figcaption");
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", host.dataset.label);
  host.append(svg, note);
  let slot = null, input = null;
  const render = () => {
    const W = Math.max(260, host.clientWidth), f = draw(D, W, state);
    svg.setAttribute("viewBox", `0 0 ${W} ${H}`);
    svg.innerHTML = f.svg;
    note.innerHTML = f.note;
    if (!f.control) return;
    if (!slot) { slot = document.createElement("div"); slot.className = "gd-control"; host.append(slot); note.setAttribute("aria-live", "polite"); }
    if (f.control.type === "range") {
      if (input) return;
      const c = f.control;
      slot.innerHTML = `<label>${c.label}<input type="range" min="${c.min}" max="${c.max}" step="${c.step}" value="${c.value}"></label>`;
      input = slot.querySelector("input");
      input.addEventListener("input", () => { c.set(+input.value); render(); });
    } else {
      if (!slot.children.length) f.control.items.forEach((_, i) => { const b = document.createElement("button"); b.type = "button"; b.className = "btn quiet small"; b.addEventListener("click", () => { slot.items[i][1](); render(); }); slot.append(b); });
      slot.items = f.control.items;
      f.control.items.forEach(([label], i) => { slot.children[i].textContent = label; });
    }
  };
  render();
  let width = host.clientWidth;
  new ResizeObserver(() => { if (host.clientWidth !== width) { width = host.clientWidth; render(); } }).observe(host);
}

async function boot() {
  const hosts = [...document.querySelectorAll("[data-fig]")];
  const get = async (url, kind) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: ${r.status}`); return r[kind](); };
  const [story, bin, power] = await Promise.all([get("data/story.json", "json"), get("data/story.bin", "arrayBuffer"), get("data/power/points.json", "json")]);
  const { layout, grid: g } = story, slopes = new Int16Array(bin, ...layout.slope), coast = new Int16Array(bin, ...layout.coast);
  const D = {
    first: story.firstYear, global: story.series, years: story.series.map((_, i) => story.firstYear + i),
    point: (id) => power.points.find((p) => p.id === id),
    rate: makeScale("temperature", story.step).color,
    slope: (lon, lat) => { const v = slopes[Math.floor((90 - lat) / 2) * g.nLon + Math.floor((lon + 180) / 2)]; return v === -32768 ? NaN : v / 1000; },
    coast(lon0, latTop, k, W, h) { let d = ""; for (let i = 0; i < coast.length; i += 4) { const [a, b, c, e] = [0, 1, 2, 3].map((q) => coast[i + q] / 100), p = [(a - lon0) * k, (latTop - b) * k, (c - lon0) * k, (latTop - e) * k]; if (Math.max(p[0], p[2]) < 0 || Math.min(p[0], p[2]) > W || Math.max(p[1], p[3]) < 0 || Math.min(p[1], p[3]) > h) continue; d += `M${p[0].toFixed(1)} ${p[1].toFixed(1)}L${p[2].toFixed(1)} ${p[3].toFixed(1)}`; } return d; },
  };
  hosts.forEach((host) => mount(host, D));
  const seen = new IntersectionObserver((entries) => { for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); seen.unobserve(e.target); } }, { threshold: 0.35 });
  hosts.forEach((host) => seen.observe(host));
}

// The contents list marks the term being read.
const links = new Map([...document.querySelectorAll(".gd-toc a")].map((a) => [a.hash.slice(1), a]));
const reading = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { links.forEach((a) => a.removeAttribute("aria-current")); links.get(e.target.id)?.setAttribute("aria-current", "true"); }
}, { rootMargin: "-30% 0px -60% 0px" });
document.querySelectorAll(".term").forEach((el) => reading.observe(el));

boot().catch(() => document.querySelectorAll("[data-fig]").forEach((el) => { el.hidden = true; }));
