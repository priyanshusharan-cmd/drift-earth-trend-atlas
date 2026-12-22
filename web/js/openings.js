// The figures that open the Field guide and About pages. Both are drawn from
// the same file as the home page (data/story.json and story.bin).
import { trend } from "./stats.js";
import { onBlue } from "./palette.js";
import { calm } from "./site.js";

const $ = (id) => document.getElementById(id);
const signed = (v, d = 2) => { const t = Math.abs(v).toFixed(d); return +t ? (v > 0 ? "+" : "−") + t : t; };
const load = async (url, as) => { const r = await fetch(url); if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`); return r[as](); };

/** Field guide: a trend is about order. The same 126 years, in order and shuffled. */
async function order(host) {
  const D = await load("data/story.json", "json"), n = D.series.length, years = D.series.map((_, i) => D.firstYear + i);
  const low = -0.62, tall = 1.95, high = (v) => ((v - low) / tall) * 100, fit = ["edge", "line"].map((name) => Object.assign(document.createElement("span"), { className: `order-fit ${name}` })); // a dark edge keeps the line clear of pale bars
  const bars = D.series.map((v, i) => {
    const el = document.createElement("i");
    el.style.cssText = `height:${high(v).toFixed(2)}%;background:${onBlue("temperature", v, 0.25)};--d:${(i * 5) % 420}`;
    return el;
  });
  host.style.setProperty("--n", n);
  host.replaceChildren(...bars, ...fit);

  const button = $("order-btn"), read = $("order-read");
  let mixed = false;
  const show = (at) => {
    // at[i] is the place in line of year i.
    const values = new Array(n);
    at.forEach((slot, i) => { values[slot] = D.series[i]; bars[i].style.setProperty("--x", slot); });
    const t = trend(years, values), y = (year) => (100 - high(t.intercept + t.slope * year)).toFixed(2);
    const [from, to] = [y(years[0]), y(years[n - 1])];
    fit.forEach((el, i) => { const w = i ? 1.5 : 4; el.style.clipPath = `polygon(0 calc(${from}% - ${w}px), 100% calc(${to}% - ${w}px), 100% calc(${to}% + ${w}px), 0 calc(${from}% + ${w}px))`; });
    const rate = `<b>${signed(t.slope * 10)} °C per decade</b>`, p = t.p < 0.001 ? "p is below 0.001" : `p is ${t.p.toFixed(2)}`;
    read.innerHTML = !mixed ? `In order, 1900 to ${years[n - 1]}: ${rate}, and ${p}. Luck alone would hardly ever do this.`
      : t.p < 0.05 ? `Shuffled: ${rate}, and ${p}. A lucky shuffle can look like a trend. Try another.`
        : `Shuffled: ${rate}, and ${p}. The same years, but no trend.`;
    button.textContent = mixed ? "Put them back in order" : "Shuffle the years";
  };
  const inOrder = years.map((_, i) => i);
  const shuffled = () => { const a = [...inOrder]; for (let i = n - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const set = (on) => { mixed = on; show(on ? shuffled() : inOrder); };
  button.addEventListener("click", () => set(!mixed));

  // The years arrive out of order, then find their places.
  if (!calm.matches) { shuffled().forEach((slot, i) => bars[i].style.setProperty("--x", slot)); void host.offsetWidth; }
  host.classList.add("ready");
  set(false);
  button.disabled = false;
}

/** About: the four questions, each answered by a drawing of the whole record. */
async function questions(host) {
  const [D, buffer] = await Promise.all([load("data/story.json", "json"), load("data/story.bin", "arrayBuffer")]);
  const { nLat, nLon } = D.grid, F = D.facts, slope = new Int16Array(buffer, ...D.layout.slope), robust = new Uint8Array(buffer, ...D.layout.robust);
  const at = (row, col) => row * nLon + col, value = (c) => (slope[c] > -32768 ? slope[c] / 1000 : NaN);
  const paint = (key, w, h, draw) => { const c = host.querySelector(`[data-ask="${key}"] canvas`); c.width = w; c.height = h; draw(c.getContext("2d")); };
  const map = (ctx, color) => { for (let r = 0; r < nLat; r++) for (let x = 0; x < nLon; x++) { ctx.fillStyle = color(at(r, x)); ctx.fillRect(x, r, 1, 1); } };
  const tone = (v) => (v === v ? onBlue("temperature", v, D.step) : "#0c3e75");

  paint("what", D.series.length * 4, D.series.length * 2, (ctx) => D.series.forEach((v, i) => { const h = ((v + 0.62) / 1.95) * ctx.canvas.height; ctx.fillStyle = onBlue("temperature", v, D.yearStep); ctx.fillRect(i * 4, ctx.canvas.height - h, 4, h); }));
  paint("where", nLon, nLat, (ctx) => map(ctx, (c) => tone(value(c))));
  paint("much", nLon * 2, nLat * 2, (ctx) => {
    for (let r = 0; r < nLat; r += 2) {
      const vals = [];
      for (let x = 0; x < nLon * 2; x++) { const v = value(at(r + Math.floor(x / nLon), x % nLon)); if (v === v) vals.push(v); }
      if (!vals.length) continue;
      const m = vals.reduce((s, v) => s + v, 0) / vals.length;
      ctx.fillStyle = tone(m); ctx.fillRect(0, r * 2, Math.max(2, (Math.abs(m) / 1.1) * ctx.canvas.width), 4);
    }
  });
  paint("real", nLon, nLat, (ctx) => map(ctx, (c) => (robust[c] ? tone(value(c)) : (c + Math.floor(c / nLon)) % 2 ? "#0c3e75" : "#1c5590")));

  const pct = (v) => `${Math.round(v * 100)}%`, say = (key, text) => { host.querySelector(`[data-ask="${key}"] p`).textContent = text; };
  say("what", `The global average has risen ${F.global.toFixed(2)} °C every decade since ${D.start}.`);
  say("where", `${pct(F.warming)} of the surface is warming and ${pct(F.cooling)} is cooling.`);
  say("much", `The Arctic gains ${F.arctic.toFixed(2)} °C a decade, ${(F.arctic / F.global).toFixed(1)} times the average.`);
  say("real", `${pct(1 - F.warming - F.cooling)} could be chance, so the atlas fades it.`);
  host.classList.add("ready");
}

for (const [id, draw] of [["order", order], ["asks", questions]]) {
  const host = $(id);
  if (host) draw(host).catch((error) => { console.warn("The opening figure is off:", error); host.closest(".opening-figure").hidden = true; });
}
