import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { PAGES, render } from "../scripts/sync_shell.mjs";

const web = new URL("../web/", import.meta.url), read = (p) => readFileSync(new URL(p, web), "utf8");
const BASE = "/drift-earth-trend-atlas/", pages = [...PAGES, "404"].map((p) => [`${p}.html`, read(`${p}.html`)]);
const files = (dir) => readdirSync(new URL(dir, web)).filter((f) => /\.(css|js)$/.test(f)).map((f) => dir + f);

test("header, footer and head tags are the same on every page", () => {
  for (const page of PAGES) assert.equal(render(page, read(`${page}.html`)), read(`${page}.html`), `${page}.html is out of date: run npm run shell`);
});

test("every internal link, picture and script exists, and so does its anchor", () => {
  for (const [name, html] of pages) {
    for (const [, url] of html.matchAll(/(?:href|src|poster)="([^"]+)"/g)) {
      if (/^(https?:|mailto:|data:)/.test(url)) continue;
      const [path, hash] = url.split("#"), local = path.split("?")[0].replace(BASE, "").replace(/^$/, path ? "index.html" : name);
      assert.ok(existsSync(new URL(local, web)), `${name} points to ${url}`);
      if (hash && local.endsWith(".html") && !hash.includes("=")) assert.match(read(local), new RegExp(`id="${hash}"`), `${name} points to ${url}`);
    }
  }
  for (const file of files("css/")) for (const [, url] of read(file).matchAll(/url\(["']?(?!data:|["'])([^)"']+)/g)) assert.ok(existsSync(new URL(url, new URL(file, web))), `${file} points to ${url}`);
});

test("nothing is loaded from another site", () => {
  for (const [name, html] of pages) {
    for (const [tag] of html.matchAll(/<(?:script|img|source|video|iframe|link)\b[^>]*>/g)) if (!/rel="canonical"/.test(tag)) assert.doesNotMatch(tag, /(?:src|href|poster)="(?:https?:)?\/\//, `${name}: ${tag}`);
  }
  for (const file of [...files("css/"), ...files("js/")]) assert.doesNotMatch(read(file), /(?:url\(|import\s*\(?|fetch\()\s*["'`]?https?:/, file);
});

test("pages have one title, one main heading, unique ids and described pictures", () => {
  const titles = new Set();
  for (const [name, html] of pages) {
    titles.add(html.match(/<title>(.+?)<\/title>/)[1]);
    assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `${name} headings`);
    const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
    assert.equal(new Set(ids).size, ids.length, `${name} repeats an id`);
    for (const [img] of html.matchAll(/<img\b[^>]*>/g)) assert.match(img, /\salt="/, `${name}: ${img}`);
    assert.match(html, /<html lang="en">/, name);
  }
  assert.equal(titles.size, pages.length);
});
