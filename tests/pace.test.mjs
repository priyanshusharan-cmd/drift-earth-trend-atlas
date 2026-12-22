// The frame pacing rules, tried on imaginary computers.
import test from "node:test";
import assert from "node:assert/strict";
import { createPace } from "../web/js/story/pace.js";

/** drawing(density, ms) gives the time one frame needs; the screen shows it at its next refresh. */
function run({ hz, drawing, seconds = 20, width = 1440, height = 900 }) {
  let queue = [], now = 0, resizes = 0, frame = 0;
  const refresh = 1000 / hz;
  globalThis.devicePixelRatio = 2;
  globalThis.requestAnimationFrame = (f) => queue.push(f);
  const pace = createPace();
  for (let i = 0; i < 70; i++) { now += refresh; const due = queue; queue = []; due.forEach((f) => f(now)); }
  pace.start();
  let density = pace.density(width, height);
  for (now = 0; now < seconds * 1000; now += frame) {
    frame = Math.ceil(drawing(density, now) / refresh - 0.02) * refresh;
    if (pace.tick(frame, true)) { resizes++; density = pace.density(width, height); }
  }
  return { fps: Math.round(1000 / frame), density, resizes };
}

test("a fast computer keeps full sharpness at 60 and 120 frames a second", () => {
  for (const hz of [60, 120]) assert.deepEqual(run({ hz, drawing: () => 4 }), { fps: hz, density: 2, resizes: 0 });
});

test("slow graphics get softer until the motion is smooth", () => {
  for (const [hz, cost] of [[60, 5.5], [60, 14], [120, 2.6]]) {
    const r = run({ hz, drawing: (d) => cost * d * d });
    assert.equal(r.fps, hz);
    assert.ok(r.density < 2);
  }
});

test("sharpness is kept when giving it up does not help", () => {
  assert.equal(run({ hz: 60, drawing: () => 30 }).density, 2);
});

test("sharpness comes back after a slow start", () => {
  const r = run({ hz: 60, seconds: 60, drawing: (d, ms) => (ms < 4000 ? 9 : 3) * d * d });
  assert.deepEqual([r.fps, r.density], [60, 2]);
});

test("a battery saver that caps the screen at 30 is left alone", () => {
  assert.deepEqual(run({ hz: 30, drawing: () => 4 }), { fps: 30, density: 2, resizes: 0 });
  assert.ok(run({ hz: 30, drawing: (d) => 14 * d * d }).density < 2, "a truly slow drawing still gets softer");
});

test("a change that does not help is tried less and less often", () => {
  assert.ok(run({ hz: 60, drawing: () => 30, seconds: 300 }).resizes <= 8);
});

test("a very large window starts below twice the pixels", () => {
  const { density } = run({ hz: 60, drawing: () => 4, seconds: 1, width: 2560, height: 1440 });
  assert.ok(density > 1.1 && density < 1.25);
});

test("frames at rest are not mistaken for slow ones", () => {
  globalThis.requestAnimationFrame = () => {};
  const pace = createPace();
  pace.start();
  for (let i = 0; i < 500; i++) assert.equal(pace.tick(40, false), false);
});
