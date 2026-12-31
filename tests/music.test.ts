import assert from "node:assert/strict";
import test from "node:test";
import { createGrid } from "../src/loading/grid.ts";
import { callRecorder, mostCalls } from "../src/music/calls.ts";
import { drawRoll, nowColumn, timeAt } from "../src/music/draw.ts";
import {
  frequencyOf,
  noteFrom,
  places,
  scoreOf,
  soundingAt,
} from "../src/music/score.ts";

const sites = ["fib", "main", "show"].map((fn, i) => ({ fn, line: i + 1 }));
// What the probes of a program say that calculates a Fibonacci number.
function record(depth: number, end = true) {
  let full = 0;
  const recorder = callRecorder(sites.length, () => full++);
  const { profile_enter: enter, profile_leave: leave } = recorder.imports;
  const fib = (n: number) => {
    enter(0);
    if (n > 1) {
      fib(n - 1);
      fib(n - 2);
    }
    leave(0);
  };
  enter(1);
  fib(depth);
  enter(2);
  leave(2);
  if (end) leave(1);
  return { calls: recorder.finish(), full };
}

test("calls keep their order, their depth and how long they took", () => {
  const { calls, full } = record(2);
  assert.equal(full, 0);
  assert.deepEqual(calls, [
    { fn: 1, depth: 0, start: 0, length: 5 },
    { fn: 0, depth: 1, start: 1, length: 3 },
    { fn: 0, depth: 2, start: 2, length: 1 },
    { fn: 0, depth: 2, start: 3, length: 1 },
    { fn: 2, depth: 1, start: 4, length: 1 },
  ]);
  // exit() leaves main open.
  assert.deepEqual(record(2, false).calls, calls);
});

test("a program that never ends stops being recorded", () => {
  const { calls, full } = record(20);
  assert.equal(full, 1);
  assert.equal(calls.length, mostCalls);
  assert.equal(calls[0].length, mostCalls);
  assert.ok(calls.every(({ start, length }) => start + length <= mostCalls));
});

test("every note is on the scale, also in a very deep recursion", () => {
  const calls = Array.from({ length: 200 }, (_, i) => ({
    fn: i ? 0 : 1,
    depth: i,
    start: i,
    length: 200 - i,
  }));
  const { notes, voices } = scoreOf(calls, sites);
  assert.equal(notes[0].place, 0);
  assert.equal(notes[2].place, notes[1].place + 1);
  assert.ok(notes.every(({ place }) => place >= 0 && place < places));
  assert.equal(voices[0].calls, 199);
  assert.ok(frequencyOf(0) > 80 && frequencyOf(places - 1) < 3000);
  assert.equal(Math.round(frequencyOf(10)), 440);
});

test("what sounds is the call and all that wait for it", () => {
  const score = scoreOf(record(2).calls, sites);
  const names = (time: number) =>
    soundingAt(score, time).map(({ fn }) => sites[fn].fn);
  assert.deepEqual(names(0.5), ["main"]);
  assert.deepEqual(names(3.5), ["main", "fib", "fib"]);
  assert.deepEqual(names(4.2), ["main", "show"]);
  assert.deepEqual(names(9), []);
  assert.equal(noteFrom(score, 2.1), 3);
  assert.equal(noteFrom(score, -1), 0);
});

test("the roll shows the notes where they are played", () => {
  const score = scoreOf(record(18).calls, sites);
  const grid = createGrid(160, 40, 1.9);
  const now = nowColumn(160);
  assert.equal(timeAt(160, 12, now), 12);
  const start = performance.now();
  for (let i = 0; i < 50; i++)
    drawRoll(grid, score, {
      time: i * 70 + 0.3,
      muted: new Set(),
      still: false,
    });
  assert.ok((performance.now() - start) / 50 < 10);
  const lit = (muted: Set<number>) => {
    drawRoll(grid, score, { time: 50.3, muted, still: true });
    return grid.light.filter((light) => light > 0.5).length;
  };
  assert.ok(lit(new Set([0, 1, 2])) < lit(new Set()));
});
