// Place search: a text box with suggestions (countries and cities), typed
// coordinates, and an optional "use my location" button. It follows the ARIA
// combobox pattern, so it works with a keyboard and a screen reader.

const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").trim();
const ALIAS = {
  "united states": "usa us america", "united kingdom": "uk britain england scotland wales", "united arab emirates": "uae",
  "democratic republic of the congo": "drc congo kinshasa", "republic of the congo": "congo brazzaville", "czechia": "czech republic", "myanmar": "burma",
  "eswatini": "swaziland", "turkey": "turkiye", "cote d ivoire": "ivory coast", "netherlands": "holland", "bengaluru": "bangalore",
  "mumbai": "bombay", "kolkata": "calcutta", "chennai": "madras", "kyiv": "kiev", "timor leste": "east timor", "delhi": "new delhi",
};

let cache = null;
export async function loadPlaces() {
  cache ??= fetch("data/places.json").then((r) => {
    if (!r.ok) throw new Error(`Could not load the place list (HTTP ${r.status}).`);
    return r.json();
  }).then((d) => [
    ...d.countries.map(([name, lon, lat]) => ({ type: "country", name, note: "Country", lon, lat })),
    ...d.cities.map(([name, country, lon, lat]) => ({ type: "city", name, note: country, lon, lat })),
  ].map((p) => ({ ...p, key: plain(p.name), more: ALIAS[plain(p.name)] ?? "" })));
  return cache;
}

/** Best matches first: names that start with the text, then words inside them. */
export function match(places, text, limit = 8) {
  const q = plain(text);
  if (!q) return [];
  const rank = (p) => (p.key === q ? 0 : p.key.startsWith(q) ? 1 : p.more.split(" ").includes(q) || p.more === q ? 1 : ` ${p.key}`.includes(` ${q}`) ? 2 : ` ${p.more}`.includes(` ${q}`) ? 3 : p.key.includes(q) ? 4 : 9);
  return places.map((p) => [rank(p), p]).filter(([r]) => r < 9)
    .sort((a, b) => a[0] - b[0] || a[1].name.length - b[1].name.length).slice(0, limit).map(([, p]) => p);
}

/** "12.97, 77.59" or "13N 78E" → a point, or null. */
export function parseCoords(text) {
  const m = text.trim().match(/^(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([NS])?[\s,;]+(-?\d{1,3}(?:\.\d+)?)\s*°?\s*([EW])?$/i);
  if (!m) return null;
  const lat = +m[1] * (/s/i.test(m[2] ?? "") ? -1 : 1), lon = +m[3] * (/w/i.test(m[4] ?? "") ? -1 : 1);
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const say = `${Math.abs(lat)}°${lat < 0 ? "S" : "N"}, ${Math.abs(lon)}°${lon < 0 ? "W" : "E"}`;
  return { type: "point", name: say, note: "Coordinates", lon, lat };
}

/**
 * host: an element with the class "find" holding a labelled input.
 * onChoose(place) runs when a place is picked; onPreview(place | null) runs as
 * the highlighted suggestion changes.
 */
export function createSearch(host, { onChoose, onPreview = () => {} }) {
  const input = host.querySelector("input"), list = host.querySelector(".find-list"), note = host.querySelector(".find-note"), here = host.querySelector(".find-here");
  const id = list.id;
  let items = [], active = -1;

  const close = () => { list.hidden = true; input.setAttribute("aria-expanded", "false"); input.removeAttribute("aria-activedescendant"); if (active >= 0) onPreview(null); active = -1; };
  function mark(i) {
    active = i;
    [...list.children].forEach((li, k) => li.setAttribute("aria-selected", String(k === i)));
    if (i < 0) { input.removeAttribute("aria-activedescendant"); return; }
    input.setAttribute("aria-activedescendant", `${id}-${i}`);
    list.children[i].scrollIntoView({ block: "nearest" });
    onPreview(items[i]);
  }
  async function update() {
    const text = input.value;
    note.textContent = "";
    if (!text.trim()) { close(); return; }
    const point = parseCoords(text);
    try { items = point ? [point] : match(await loadPlaces(), text); } catch (error) { note.textContent = error.message; return; }
    if (input.value !== text) return;
    list.replaceChildren(...items.map((p, i) => {
      const li = document.createElement("li"), small = document.createElement("span");
      li.id = `${id}-${i}`; li.setAttribute("role", "option"); li.setAttribute("aria-selected", "false");
      small.textContent = p.note; li.append(p.name, small);
      return li;
    }));
    if (!items.length) { close(); note.textContent = "No match. Try a country, a large city, or coordinates such as 13, 78."; return; }
    list.hidden = false;
    input.setAttribute("aria-expanded", "true");
    mark(0);
  }
  function choose(place) {
    input.value = place.name;
    active = -1;
    close();
    onChoose(place);
  }

  input.addEventListener("focus", () => loadPlaces().catch(() => {}), { once: true });
  input.addEventListener("input", update);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (list.hidden) { update(); return; }
      mark((active + (e.key === "ArrowDown" ? 1 : -1) + items.length) % items.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!list.hidden && active >= 0) choose(items[active]); else update();
    } else if (e.key === "Escape") close();
  });
  input.addEventListener("blur", () => setTimeout(close, 120));
  list.addEventListener("pointerdown", (e) => e.preventDefault()); // keep the focus in the box
  list.addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) choose(items[[...list.children].indexOf(li)]); });
  list.addEventListener("pointermove", (e) => { const li = e.target.closest("li"); if (li && e.pointerType === "mouse") { const i = [...list.children].indexOf(li); if (i !== active) mark(i); } });

  if (here) {
    here.hidden = !("geolocation" in navigator);
    here.addEventListener("click", () => {
      note.textContent = "Asking your browser for your location…";
      navigator.geolocation.getCurrentPosition(
        ({ coords }) => { note.textContent = ""; onChoose({ type: "point", name: "Your location", note: "", lon: coords.longitude, lat: coords.latitude }); },
        (error) => { note.textContent = error.code === 1 ? "Location is blocked for this site. Search for a place instead." : "Your location could not be found. Search for a place instead."; },
        { maximumAge: 6e5, timeout: 1e4 },
      );
    });
  }
  return { close };
}
