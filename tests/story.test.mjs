import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { CASES } from "../web/js/case-list.js";

const web = new URL("../web/", import.meta.url), read = (p) => readFileSync(new URL(p, web), "utf8");
const story = JSON.parse(read("data/story.json")), html = read("index.html");
const words = html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ");
const pct = (v) => `${Math.round(v * 100)}%`, per = (v) => Math.abs(v).toFixed(2);
const says = (text, why) => assert.ok(words.includes(text), `the home page should say "${text}" (${why})`);

test("the committed story data matches the NASA grids", () => {
  execFileSync(process.execPath, [new URL("../scripts/build_story.mjs", import.meta.url).pathname, "--check"], { stdio: "pipe" });
});

test("the home page quotes the computed numbers", () => {
  const { facts, decades } = story;
  says(`In the 1900s, ${pct(decades[0].warmer)} of the planet was warmer than average.`, "first decade");
  says(`In the last ten years, ${pct(decades.at(-1).warmer)} was.`, "latest decade");
  says(`About ${per(facts.global)} °C every decade`, "global rate");
  says(`the average is ${per(facts.arctic)} °C per decade`, "Arctic rate");
  assert.ok(facts.arctic / facts.global > 3, "more than three times the pace of the planet");
  says(`With ${facts.tested.toLocaleString("en")} tests at once`, "tests");
  says(`one in ten of the ${facts.robust.toLocaleString("en")} tiles`, "robust tiles");
  says(`${pct(facts.warming)} robust warming`, "share warming");
  says(`${pct(facts.cooling)} robust cooling`, "share cooling");
  assert.match(html, new RegExp(`id="y-year">${facts.warmest.year}<`));
  assert.match(html, new RegExp(`id="y-value">\\+${facts.warmest.value.toFixed(2)} °C<`));
});

test("the two map callouts sit on the extremes", () => {
  const bin = readFileSync(new URL("data/story.bin", web)), { grid: g, layout } = story;
  const slope = (lon, lat) => bin.readInt16LE(layout.slope[0] + 2 * (Math.floor((90 - lat) / 2) * g.nLon + Math.floor((lon + 180) / 2))) / 1000;
  const calls = [...html.matchAll(/data-lon="(-?\d+)" data-lat="(-?\d+)"><span><b>([+−])([\d.]+) °C per decade/g)];
  assert.equal(calls.length, 2);
  for (const [, lon, lat, sign, size] of calls) assert.ok(Math.abs(slope(+lon, +lat) - (sign === "−" ? -1 : 1) * size) < 0.0101, `${lon}, ${lat}: ${slope(+lon, +lat)}`);
});

test("the case files show their own results and open the right view", () => {
  const cards = [...html.matchAll(/href="atlas\.html#([^"]+)">([\s\S]*?)<\/a>/g)].map(([, hash, body]) => ({ q: new URLSearchParams(hash.replaceAll("&amp;", "&")), body })).filter((c) => c.q.has("k"));
  assert.equal(cards.length, CASES.length);
  for (const k of CASES) {
    const card = cards.find((c) => c.q.get("k") === k.id), r = story.cases.find((c) => c.id === k.id);
    assert.ok(card, k.id);
    assert.equal(card.q.get("y"), `${r.start}-${r.end}`, `${k.id} years`);
    const shown = [...card.body.matchAll(/<b>([\d.]+)/g)].map((m) => m[1]), known = [r.slope, r.global, r.whole?.slope].filter((v) => v != null).map(per);
    assert.ok(shown.length > 0, `${k.id} shows a number`);
    for (const n of shown) assert.ok(known.includes(n), `${k.id}: ${n} is not one of ${known}`);
  }
});
