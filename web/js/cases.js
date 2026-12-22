// Case files on the atlas page: a note above the map with the question and
// what to look for, and the list at the end of the page.

import { CASES } from "./case-list.js";

const $ = (id) => document.getElementById(id);
const link = (c) => `#${c.hash}&k=${c.id}`;

/** Show the case named in the address bar, if any. Returns its id or null. */
export function showCases() {
  const id = new URLSearchParams(location.hash.slice(1)).get("k");
  const at = CASES.findIndex((c) => c.id === id), c = CASES[at];
  $("case-note").hidden = !c;
  $("case-rows").replaceChildren(...CASES.map((k) => {
    const li = document.createElement("li"), a = document.createElement("a"), img = document.createElement("img"), text = document.createElement("span");
    a.href = link(k);
    if (k === c) a.setAttribute("aria-current", "true");
    Object.assign(img, { src: `assets/cases/${k.id}.svg`, width: 128, height: 96, loading: "lazy", alt: "" });
    text.textContent = k.question;
    a.append(img, text);
    li.append(a);
    return li;
  }));
  if (!c) return null;
  $("case-title").textContent = `Case file: ${c.title}`;
  $("case-question").textContent = c.question;
  $("case-look").textContent = c.look;
  $("case-next").href = link(CASES[(at + 1) % CASES.length]);
  return c.id;
}

$("case-close").addEventListener("click", () => {
  $("case-note").hidden = true;
  const p = new URLSearchParams(location.hash.slice(1));
  p.delete("k");
  history.replaceState(null, "", `#${p}`);
  dispatchEvent(new Event("caseclosed"));
});
// Opening another case from the end of the page brings the map back into view.
for (const el of [$("case-rows"), $("case-next")]) el.addEventListener("click", (e) => { if (e.target.closest("a")) scrollTo({ top: 0, behavior: "auto" }); });
