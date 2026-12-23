<div align="center">

<a href="https://priyanshusharan-cmd.github.io/drift-earth-trend-atlas/"><img src="docs/assets/hero.svg" alt="Drift: where is Earth changing, and how fast? One stripe for every year since 1900, from NASA's global temperature record" width="100%"/></a>

</div>

**Drift shows what is changing on Earth, where, how fast, and whether the change is real.** It tests every place in NASA's temperature and rainfall records, live in your browser.

[**Open Drift**](https://priyanshusharan-cmd.github.io/drift-earth-trend-atlas/) · [Atlas](https://priyanshusharan-cmd.github.io/drift-earth-trend-atlas/atlas.html) · [Point lab](https://priyanshusharan-cmd.github.io/drift-earth-trend-atlas/points.html) · [Field guide](https://priyanshusharan-cmd.github.io/drift-earth-trend-atlas/learn.html) · [Slides](https://priyanshusharan-cmd.github.io/drift-earth-trend-atlas/slides.html) · [User manual](docs/USER_MANUAL.md)

It began as an entry to the [NASA Space Apps Challenge 2026](https://www.spaceappschallenge.org/2026/) challenge "Be an Earth System Trend Detective".

## What you can do

- **Follow the story.** The home page is drawn from 16,200 map tiles. As you scroll they warm from the 1900s to today, open into a map, sort themselves by latitude and stack into one stripe per year.
- **Ask your own question.** In the atlas, choose temperature or rainfall, a season and any span of ten years or more. Drift fits a trend and runs a significance test for every tile, then writes the answer in a sentence.
- **Look up a place.** Search for a country or city, click a tile or outline a region. You get its full record, the trend with its 95% range, the largest shift, and a CSV download.
- **Open a case file.** Six questions, from Arctic warming to the Sahel rains, each open the live analysis.
- **Compare eight places.** The Point lab adds humidity and wind from NASA POWER.
- **Learn the method.** The field guide explains twelve terms in plain words, each with a figure drawn from real records.

Every view has its own link, so you can share exactly what you see. It works with a keyboard, on a phone, in light and dark, and with reduced motion.

![The atlas, with a written answer above a map of temperature trends](web/assets/shots/atlas.jpg)

## Case files

| Question | Data |
|---|---|
| Is the Arctic really warming faster than the rest of the planet? | GISTEMP, whole year, 1981–2025 |
| Is Siberia warming more in winter than in the year as a whole? | GISTEMP, Dec–Feb, 1981–2026 |
| Why is one patch of ocean south of Greenland barely warming? | GISTEMP, whole year, 1900–2025 |
| Has summer monsoon rain over India changed since 1979? | GPCP, Jun–Aug, 1979–2025 |
| After the droughts of the 1970s and 80s, is the Sahel getting wetter? | GPCP, Jun–Aug, 1983–2025 |
| Can rain rise in one part of the Pacific and fall in another? | GPCP, whole year, 1979–2025 |

## Point lab

The [Point lab](https://priyanshusharan-cmd.github.io/drift-earth-trend-atlas/points.html) uses NASA's [POWER](https://power.larc.nasa.gov/) service, which draws on the MERRA-2 reanalysis. Drift computes day-weighted means from the monthly values, tests every place, and controls false discoveries across all eight.

| Place | Why it's interesting |
|---|---|
| Northern India | Monsoon, aerosols and irrigation; one of the few places where air temperature is falling |
| Central Amazon | Rainforest rainfall and drought |
| Arctic Alaska | Arctic amplification |
| Central Sahara | The driest air on the list |
| Central Europe | The fastest-warming place in the set |
| Eastern Australia | Drought and flood swings |
| Equatorial Pacific | The heart of El Niño |
| East Africa | The "East African paradox" in long rains |

## How it works

1. `scripts/build_data.py` downloads NASA's original NetCDF files and averages months into years and seasons, weighted by the days in each month. The result is stored as compact int16 grids at GISTEMP's own 0.01 precision. Drift fills nothing in: a season needs all of its months and a year needs at least ten.
2. In the browser, a pool of web workers computes every tile's trend and test in parallel.
3. The page applies false discovery control across the whole map, finds connected regions of change and writes the answer.
4. `scripts/build_story.mjs` prepares the home page from the same grids with the same statistics code. The tests fail if a number on the page no longer matches the data.

There is no server, account, cookie, tracker or third-party request, and no build step: the site is plain HTML, CSS and JavaScript modules.

## The statistics

<img src="docs/assets/method.svg" alt="Of 16,200 map tiles, 15,919 have enough years to test and 13,273 hold up. 80% of the planet is warming." width="100%"/>

<sub>Surface temperature, whole year, 1981 to 2025. Percentages are of the planet's area.</sub>

| Step | Method | Why | Reference |
|---|---|---|---|
| Trend | **Sen's slope**, the median of all pairwise slopes | Robust to outliers and single freak years | Sen (1968) |
| Significance | **Mann–Kendall** test with tie correction | Rank-based, no normality assumption | Mann (1945), Kendall (1975) |
| Persistence | Variance inflated from significant autocorrelations of detrended ranks | Neighbouring years are alike; ignoring it overstates certainty | Hamed & Rao (1998) |
| Slope interval | 95% interval from the ranked pairwise slopes | Shows the range of plausible rates | Gilbert (1987) |
| Field significance | **Benjamini–Hochberg** false discovery rate, q = 0.10 | Thousands of tests at once produce lucky false alarms | Benjamini & Hochberg (1995), Wilks (2016) |
| Change point | **Pettitt** test on a place or region | A step can masquerade as a trend | Pettitt (1979) |
| Regional means | cos(latitude) area weights; years under 80% coverage skipped | Fair averages over any box | |

`tests/stats.test.mjs` checks the JavaScript against `pymannkendall` and `scipy.stats.theilslopes` on reference series, including autocorrelated and heavily tied ones.

**Limits.** A robust trend means a change is unlikely to be noise. It does not explain the cause. Early GISTEMP decades rest on few stations, so tiles with data in fewer than 70% of the chosen years are left blank. Outlined regions are latitude–longitude rectangles that include land and ocean alike.

## Data

| Variable | Product | Grid | Period |
|---|---|---|---|
| Surface temperature anomaly (°C vs 1951–1980) | [NASA GISS GISTEMP v4](https://data.giss.nasa.gov/gistemp/) | 2°, 1200 km smoothing | 1900–present |
| Air temperature, precipitation, relative humidity, wind speed at 8 points | [NASA POWER](https://power.larc.nasa.gov/) monthly point API (MERRA-2 and POWER sources, v2.10) | point | 1984–2024 |
| Precipitation (mm/day) | [GPCP v2.3 monthly](https://www.ncei.noaa.gov/products/climate-data-records/precipitation-gpcp-monthly) (NASA GSFC / UMD, via NOAA NCEI) | 2.5° | 1979–present |

To add a dataset, add an entry to `datasets.json` (a single NetCDF URL or a directory of monthly files) and run the build. The app reads the catalog and each dataset's `meta.json`, so new datasets appear without code changes.

## Run it locally

```sh
git clone https://github.com/priyanshusharan-cmd/drift-earth-trend-atlas
cd drift-earth-trend-atlas
npm run dev        # http://localhost:4173
npm test           # statistics, story data and page checks (Node 22)
```

The processed data is included, so nothing else is needed. To rebuild it from NASA's servers (Python 3.10+):

```sh
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
npm run data                                   # all datasets, then the home page story
.venv/bin/python scripts/build_data.py gpcp --refresh
```

The header, footer and shared head tags live in `scripts/sync_shell.mjs`. After editing them, run `npm run shell`.

## Project layout

```text
web/index.html              home page and its scrolling story
web/atlas.html              the atlas
web/points.html             Point lab: NASA POWER at eight places
web/learn.html              field guide
web/about.html              the challenge, method, data and author
web/slides.html             seven slides
web/css/                    base.css is shared; the others belong to pages
web/js/home.js              home page controller
web/js/story/tiles.js       WebGL 2 engine that moves the 16,200 tiles
web/js/story/pace.js        keeps motion smooth on fast and slow computers
web/js/openings.js          the figures that open the field guide and About pages
web/js/atlas.js             atlas state, rendering and interaction
web/js/map.js               globe and Equal Earth map
web/js/worker.js            trends per tile, run on a pool of workers
web/js/stats.js             Sen, Mann–Kendall (Hamed–Rao), Pettitt, FDR, regional means
web/data/                   NASA grids, story data, places and coastlines
scripts/                    data builds and shared page parts
tests/                      statistics, story and page tests
docs/design.md              why the site looks and moves the way it does
```

## Credits

**Data:** GISTEMP Team (NASA GISS); GPCP (Adler et al., 2018); NASA POWER Project (NASA Langley Research Center), using MERRA-2 (NASA GMAO).

**Libraries and assets:** D3 and TopoJSON (ISC, Mike Bostock); Natural Earth via world-atlas (public domain); ColorBrewer palettes (Cynthia Brewer); Climate Crisis typeface (Daniel Coull and Eino Korkala, for Helsingin Sanomat) and Special Gothic (Alistair McCready), both SIL OFL.

**Use of AI:** AI coding assistants helped write parts of the code and documentation. All scientific values come from NASA data, and the statistics are checked against independent reference libraries in the test suite.

**Built by** [Priyanshu Sharan](https://github.com/priyanshusharan-cmd), BMS College of Engineering, Bengaluru. Code is under the [MIT License](LICENSE). Drift is not endorsed by NASA.

**More:** [User manual](docs/USER_MANUAL.md) · [Privacy](docs/PRIVACY_POLICY.md) · [Terms](docs/TERMS_AND_CONDITIONS.md)
