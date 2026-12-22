// Keeps the shared header, footer and <head> tags identical on every page.
// Edit them here, then run:  npm run shell
//
// Pages mark the places to fill with <!-- shell:name --> … <!-- /shell:name -->.

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

export const SITE = "https://priyanshusharan-cmd.github.io/drift-earth-trend-atlas/";
export const PAGES = ["index", "atlas", "points", "learn", "about", "slides", "demo"];
const REPO = "https://github.com/priyanshusharan-cmd/drift-earth-trend-atlas";
const NAV = [["atlas.html", "Atlas"], ["index.html#cases", "Case files"], ["points.html", "Point lab"], ["learn.html", "Field guide"], ["about.html", "About"]];

const attr = (s) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");

export function shell(page, html) {
  const title = html.match(/<title>(.*?)<\/title>/)[1], description = html.match(/<meta name="description" content="(.*?)">/)[1];
  const url = SITE + (page === "index" ? "" : `${page}.html`);
  return {
    head: `
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; worker-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="theme-color" content="${["index", "slides"].includes(page) ? "#053061" : "#eef3f5"}"${["index", "slides"].includes(page) ? "" : " data-auto"}>
  <link rel="canonical" href="${url}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="Drift">
  <meta property="og:title" content="${attr(title)}">
  <meta property="og:description" content="${description}">
  <meta property="og:url" content="${url}">
  <meta property="og:image" content="${SITE}assets/share.jpg">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="A globe of NASA temperature tiles, half in the 1900s and half today, behind the word Drift.">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="icon" href="assets/icon.svg" type="image/svg+xml">
  <link rel="icon" href="assets/icon-192.png" type="image/png" sizes="192x192">
  <link rel="apple-touch-icon" href="assets/icon-180.png">
  <link rel="manifest" href="site.webmanifest">
  <link rel="preload" href="fonts/special-gothic.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="fonts/special-gothic-expanded.woff2" as="font" type="font/woff2" crossorigin>
  <style>@view-transition { navigation: auto; } @media (prefers-reduced-motion: reduce) { @view-transition { navigation: none; } }</style>
  <script src="js/theme.js"></script>
  <link rel="stylesheet" href="css/base.css">
  `,
    header: `
  <a class="skip" href="#main">Skip to the content</a>
  <header class="bar">
    <a class="brand" href="index.html"${page === "index" ? ' aria-current="page"' : ""} translate="no">DRIFT</a>
    <button class="menu-btn" type="button" aria-expanded="false" aria-controls="menu">Menu</button>
    <nav class="menu" id="menu" aria-label="Main">
${NAV.map(([href, label]) => `      <a href="${href}"${href === `${page}.html` ? ' aria-current="page"' : ""}>${label}</a>`).join("\n")}
    </nav>
    <button class="icon-btn theme-toggle" type="button" aria-label="Switch between light and dark" title="Switch between light and dark">
      <svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path class="half" d="M12 4a8 8 0 0 1 0 16z"/></svg>
    </button>
    <span class="thread" aria-hidden="true"></span>
  </header>
  `,
    footer: `
  <footer class="foot">
    <div class="foot-in">
      <div>
        <p class="foot-word" translate="no">DRIFT</p>
        <p>An open atlas of how Earth’s climate is changing, computed in your browser from NASA records.</p>
      </div>
      <nav aria-label="Explore">
        <h2>Explore</h2>
        <ul>
          <li><a href="atlas.html">Atlas</a></li>
          <li><a href="index.html#cases">Case files</a></li>
          <li><a href="points.html">Point lab</a></li>
        </ul>
      </nav>
      <nav aria-label="Understand">
        <h2>Understand</h2>
        <ul>
          <li><a href="learn.html">Field guide</a></li>
          <li><a href="atlas.html#method">How a trend is tested</a></li>
          <li><a href="about.html#data">Data and credits</a></li>
        </ul>
      </nav>
      <nav aria-label="Project">
        <h2>Project</h2>
        <ul>
          <li><a href="about.html">About Drift</a></li>
          <li><a href="${REPO}">Source code</a></li>
          <li><a href="${REPO}/issues/new">Report a problem</a></li>
        </ul>
      </nav>
      <p class="foot-note fine">Data: NASA GISS GISTEMP v4, GPCP v2.3 and NASA POWER. Drift is an independent project and is not endorsed by NASA. It uses no cookies, accounts or trackers.</p>
    </div>
  </footer>
  `,
  };
}

export function render(page, html) {
  const parts = shell(page, html);
  return html.replace(/<!-- shell:(\w+) -->[\s\S]*?<!-- \/shell:\1 -->/g, (_, name) => `<!-- shell:${name} -->${parts[name]}<!-- /shell:${name} -->`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const only = process.argv.slice(2);
  for (const page of only.length ? only : PAGES) {
    const file = new URL(`../web/${page}.html`, import.meta.url);
    const before = readFileSync(file, "utf8"), after = render(page, before);
    if (after !== before) { writeFileSync(file, after); console.log(`updated web/${page}.html`); }
  }
}
