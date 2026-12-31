import assert from "node:assert/strict";
import test from "node:test";
import { createGrid } from "../src/loading/grid.ts";
import { animals, animalWidth } from "../src/race/animals.ts";
import { drawRace, laneAt, type RaceView } from "../src/race/draw.ts";
import {
  longestRun,
  median,
  placesOf,
  runningTimes,
  sameOutput,
} from "../src/race/race.ts";

test("one slow round does not change the time of a program", () => {
  assert.equal(median([5, 90, 4]), 5);
  assert.equal(median([4, 5, 6, 90]), 5.5);
});

test("the race is slowed down, but keeps its proportions", () => {
  assert.deepEqual(
    runningTimes([{ time: 100 }, { time: 50 }, { problem: "It crashed." }]),
    [longestRun, longestRun / 2, undefined],
  );
  assert.deepEqual(runningTimes([{ time: 0 }]), [longestRun]);
});

test("those as good as equal share a place", () => {
  const results = [{ time: 100 }, { time: 101 }, { time: 10 }, { problem: "" }];
  assert.deepEqual(placesOf(results), [2, 2, 1, undefined]);
});

test("only programs that ended are compared by what they print", () => {
  const one = { time: 1, output: "a" };
  assert.equal(sameOutput([one, one, { problem: "x", output: "b" }]), true);
  assert.equal(sameOutput([one, { time: 1, output: "b" }]), false);
});

test("all rows of an animal have the same width", () => {
  for (const { frames } of animals)
    for (const row of frames.flat()) assert.ok(row.length <= animalWidth);
});

test("every lane fits in a small and in a large window", () => {
  for (const [columns, rows] of [
    [44, 27],
    [170, 40],
    [20, 8],
  ])
    for (let count = 1; count <= 5; count++) {
      const grid = createGrid(columns, rows, 1.9);
      const view: RaceView = {
        time: 1,
        since: 1,
        phase: "running",
        lanes: Array.from({ length: count }, (_, i) => ({
          animal: i,
          label: "a-very-long-name-of-a-program.c -O2",
          progress: i / 4,
          time: "12.5 ms",
          place: i + 1,
        })),
      };
      for (const phase of ["waiting", "ready", "running", "over"] as const)
        drawRace(grid, { ...view, phase });
      const last = laneAt(rows, count, count - 1);
      if (rows > 25) assert.ok(last.top + last.height <= rows);
      assert.ok(grid.light.some((light) => light > 0.5));
    }
});
