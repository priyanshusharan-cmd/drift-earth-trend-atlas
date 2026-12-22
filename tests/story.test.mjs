import test from "node:test";
import { execFileSync } from "node:child_process";

test("the committed story data matches the NASA grids", () => {
  execFileSync(process.execPath, [new URL("../scripts/build_story.mjs", import.meta.url).pathname, "--check"], { stdio: "pipe" });
});
