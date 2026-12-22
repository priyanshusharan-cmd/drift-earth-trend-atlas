# How Drift is designed

This page records the decisions behind the site, so that a change to one part still fits the rest.

## The idea

The site is made of the data. The 16,200 tiles of NASA's 2° temperature grid are the picture, the animation and the layout unit. Nothing on screen is stock, and no motion is there only to decorate.

The home page travels once along the temperature scale, from its coldest colour to its hottest. The atlas is where people work, so there the interface stays quiet and colour belongs to the data.

## The story on the home page

One set of tiles stays on screen from the first second to the last. Each scene makes one point, and each transition is the answer to the sentence before it.

The words have one home: a caption under the picture, with the headline, the explanation and the numbers always in the same three places. A line of six parts separates it from the picture and fills as you read.

| Scene | What it says | What the tiles do | What the numbers show |
|---|---|---|---|
| 1 | Where is Earth changing, and how fast? | A globe of the 1900s. The pointer flips tiles over to today and reads out both values. | Then and now, for the place under the pointer |
| 2 | 15% of the planet was above average. Then 99% was. | The globe steps through thirteen decades as you scroll. | Thirteen decades, filling up |
| 3 | How fast? About 0.2 °C every decade. | The globe unfolds. Tiles change from "how warm" to "how fast". | The colour scale |
| 4 | The further north, the faster. | Each tile slides to its own latitude and rate. | The Arctic beside the planet |
| 5 | One stripe for every year since 1900. | Tiles stack into 126 years. | One year and its temperature |
| 6 | Now look up your place. | The stripes roll back into a globe that can be searched and clicked. | The search box |

After the story the page becomes an ordinary document: case files, method, data.

## The other pages

Every page makes the same journey as the home page. It opens on the coldest colour of the scale and ends on the hottest, where the wordmark melts. The part you read or work in stays pale, or dark in the dark theme.

Each opening has a headline, a short introduction and one figure made from the data:

| Page | Its opening |
|---|---|
| Atlas | The controls and the written answer |
| Point lab | A tile for each of 41 years at eight places. Point at one to read it. |
| Field guide | The years since 1900 as bars. Shuffle them and the trend is gone, because a trend is about order. |
| About | The four questions, each drawn from the whole record |
| Film | The film |
| Not found | A melted 404 on the hottest colour |

The classes `.cold` and `.hot` in `base.css` carry these colours. Any control placed inside takes them on by itself.

## Words

- One idea per scene: a headline of ten words or fewer, then two or three short sentences.
- Every number is computed by `scripts/build_story.mjs` with the same code the atlas uses, and `tests/story.test.mjs` checks it.
- Headings carry their own weight. No labels above headings, no section numbers, no slogans.
- Buttons say what happens: "Open the atlas", "Download CSV".

## Motion

- **Scroll is the clock.** The story is drawn from one number, so it runs backwards as well as forwards and never gets out of step.
- **Hold, then move.** Each scene holds still while its words are read. Tiles travel only between scenes. Halfway, the caption swaps in place, so there is always something to read.
- **One wave.** Tiles start at slightly different moments, ordered by longitude, latitude or year, so a change crosses the screen in the direction the sentence points.
- **One curve.** Interface motion uses `cubic-bezier(.22, 1, .36, 1)` at 160 ms for feedback, 320 ms for state changes and 700 ms for arrivals.
- **Across pages.** Choosing a place on the last globe opens the atlas on the same place, and the map unfolds from there. The blue opening stays in place from one page to the next and changes its height. The old words fade out before the new ones fade in, so two headlines are never on screen together. The thin band of climate stripes under the header fills from 1900 to 2025 as you read any page.
- **Figures play once.** Charts and the field guide drawings animate the first time they are seen, then stay still unless someone changes them.
- **Words hold still.** Text that changes, such as a place name or a year, sits in a box with a fixed size, so nothing beside it moves.
- **Smooth first.** Motion runs at the refresh rate of the screen, up to 120 frames a second. When a computer falls behind, the picture gets a little softer instead of slower, and sharpens again once there is room.
- **Every window shape.** The caption is measured first and is as tall as its longest scene. The picture gets everything above it, so tiles never cross the words. A phone on its side gets words on the left and the picture on the right. Turning or resizing keeps your place in the story.
- **Reduced motion.** Scenes change without travel, nothing plays by itself, and every control still works.

## Colour

Temperature uses ColorBrewer RdBu and precipitation uses BrBG, both with 11 classes. The home page background takes its colours from RdBu. Elsewhere the interface uses only deep blue, white and cool greys, so red in a figure always means "warming" or "rising". The one exception is the end of each page, which is the end of the scale.

## Type

| Face | Use |
|---|---|
| Climate Crisis | The wordmark and large years. Its letters melt along with Arctic sea ice records. |
| Special Gothic Expanded One | Headings |
| Special Gothic | Text, controls and charts |

All three are open licence (SIL OFL) and served from the site itself.

## Shape and spacing

Corners are square because the tiles are. Lists and tables use hairlines instead of boxes. Spacing follows a 4 px scale with more space above a heading than below it. Text lines stay under 70 characters.

## Quality bar

- Works with keyboard, touch and screen readers, in light and dark themes.
- Text contrast of at least 4.5:1.
- Without WebGL or JavaScript the home page is still a readable article with a picture.
- No accounts, cookies, trackers or third-party requests.
