// Keeps motion smooth on any machine. It learns how often the screen refreshes,
// watches how long frames really take, and gives up a little sharpness when
// they fall behind: 120 a second where the screen can show it, 60 elsewhere.

const WINDOW = 24;            // frames per reading
const FASTEST = 1000 / 120;   // no need to trade sharpness for more than this
const MOST_PIXELS = 5.2e6;    // about a 13-inch Retina window; bigger screens draw a little softer
const mean = (a) => a.reduce((s, v) => s + v, 0) / a.length;

export function createPace() {
  let times = [], screen = 1000 / 60, scale = 1, learning = true, last = 0;
  let trial = null, rest = 0, wait = 30, late = 0, good = 0, raises = 2;
  const learn = (ms) => { screen = Math.max(FASTEST, Math.min(screen, ms)); };

  // Before anything is drawn the frames are empty, so their spacing is the screen's own.
  requestAnimationFrame(function empty(now) {
    if (last && now - last > 4) times.push(now - last);
    last = now;
    if (learning && times.length < 90) requestAnimationFrame(empty);
  });

  return {
    /** Canvas pixels per CSS pixel for a drawing of this size. */
    density: (w, h) => Math.max(0.6, Math.min(devicePixelRatio || 1, 2, Math.sqrt(MOST_PIXELS / (w * h))) * scale),
    start() {
      learning = false;
      // Browsers cap every page at 30 to save battery. Drawing less would not change that.
      if (times.length > 8) screen = Math.max(FASTEST, Math.min(40, times.sort((a, b) => a - b)[times.length >> 2]));
      times = [];
    },
    /** Call once per frame with its length and whether the one before it was drawn. True when the canvas should be resized. */
    tick(dt, drawn) {
      if (!drawn || dt > 120) { times = []; return false; } // at rest, or the tab was away
      times.push(dt);
      if (times.length < WINDOW) return false;
      const now = mean(times);
      learn(times.sort((a, b) => a - b)[WINDOW >> 2]);
      times = [];

      const under60 = now > 1000 / 57 && screen < 19, behind = under60 || now > screen * 1.2;
      if (trial) {
        // Softer did not mean faster, or sharper meant slower: go back.
        const back = trial.up ? behind : now > trial.mean * 0.94, before = trial.scale;
        trial = null;
        if (back) { scale = before; rest = wait; wait *= 2; return true; }
      }
      if (rest > 0) { rest--; return false; }
      if (!behind) {
        late = 0;
        // Steady for a good while: the slow spell may have been something else.
        if (scale === 1 || !raises || ++good < 24) return false;
        good = 0; raises--;
        trial = { up: true, scale };
        scale = scale > 0.78 ? 1 : scale / 0.82;
        return true;
      }
      good = 0;
      const floor = under60 ? 0.45 : 0.7;
      if (++late < 2 || scale <= floor) return false; // one slow reading can be a hiccup
      late = 0;
      trial = { mean: now, scale };
      scale = Math.max(floor, scale * (now > 28 ? 0.66 : 0.82));
      return true;
    },
  };
}
