// Case files: guided investigations. Each one is an ordinary Drift link
// (variable, season, years, region), so it opens the same live analysis that
// anyone could build by hand.

export const CASES = [
  {
    id: "arctic",
    title: "The Arctic",
    question: "Is the Arctic really warming faster than the rest of the planet?",
    look: "Compare the trend in the panel with the global rate in the answer above the map. Then check the chart by latitude further down.",
    hash: "d=gistemp&s=annual&y=1981-2025&p=b-180.0,66.0,180.0,90.0",
  },
  {
    id: "siberia",
    title: "Siberian winters",
    question: "Is Siberia warming more in winter than in the year as a whole?",
    look: "Check whether the winter trend is robust. Then switch the season to Whole year and compare. Big swings from one winter to the next can hide a trend.",
    hash: "d=gistemp&s=djf&y=1981-2026&p=b60.0,50.0,140.0,72.0",
  },
  {
    id: "blob",
    title: "The North Atlantic cold spot",
    question: "Why is one patch of ocean south of Greenland barely warming?",
    look: "Over 125 years most of the map runs red. Find the pale and blue cells south of Greenland and read their verdict.",
    hash: "d=gistemp&s=annual&y=1900-2025&p=b-50.0,45.0,-20.0,62.0",
  },
  {
    id: "monsoon",
    title: "India’s summer monsoon",
    question: "Has June–August rainfall over India changed since 1979?",
    look: "Check whether the trend is robust. Switch the units to % of mean to compare the change with how much rain normally falls.",
    hash: "d=gpcp&s=jja&y=1979-2025&p=b68.0,8.0,90.0,28.0",
  },
  {
    id: "sahel",
    title: "The Sahel after the droughts",
    question: "After the droughts of the 1970s and 80s, is the Sahel getting wetter?",
    look: "Find the largest shift in the panel. A sudden step can look like a trend, and the Pettitt test shows when it happened.",
    hash: "d=gpcp&s=jja&y=1983-2025&p=b-15.0,10.0,35.0,18.0",
  },
  {
    id: "tropics",
    title: "Rain over the Pacific",
    question: "Can rainfall rise in one part of the Pacific while falling in another?",
    look: "Look at the map as well as the box. The list of regions further down shows wetting and drying side by side.",
    hash: "d=gpcp&s=annual&y=1979-2025&p=b120.0,-10.0,160.0,10.0",
  },
];
