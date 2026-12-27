import assert from "node:assert/strict";
import test from "node:test";
import { newDoc, type Doc } from "../src/model.ts";
import { leave, noTrail, step, type Place } from "../src/places.ts";

const at = (doc: Doc, line: number): Place => ({
  file: doc.id,
  line,
  col: 1,
  text: doc.source.split("\n")[line - 1],
});
const main = newDoc("main.c", "one\ntwo\nthree\n");
const list = newDoc("list.c", "a\nb\nc\n");
const files = [main, list];

test("goes back through every jump, and forward again", () => {
  let trail = leave(noTrail, at(main, 1));
  trail = leave(trail, at(main, 3));
  trail = leave(trail, at(list, 2));
  const visited: string[] = [];
  let here = at(list, 3);
  for (const direction of ["back", "back", "back", "forward"] as const) {
    const next = step(trail, direction, here, files)!;
    visited.push(next.place.text!);
    here = next.place;
    trail = next.trail;
  }
  assert.deepEqual(visited, ["b", "three", "one", "three"]);
  // A new jump from here leads elsewhere.
  trail = leave(trail, here);
  assert.equal(step(trail, "forward", at(list, 1), files), undefined);
});

test("skips what is gone and where the user already is", () => {
  let trail = leave(noTrail, at(main, 2));
  trail = leave(trail, at(list, 1));
  trail = leave(trail, at(main, 1));
  assert.equal(
    step(trail, "back", at(main, 1), [main])?.place.text,
    "two",
    "list.c was deleted",
  );
  assert.equal(step(noTrail, "back", at(main, 1), files), undefined);
});

test("finds a line that moved", () => {
  const trail = leave(noTrail, at(main, 2));
  const now = { ...main, source: "new\nnew\none\ntwo\nthree\n" };
  assert.equal(step(trail, "back", undefined, [now])!.place.line, 4);
  const shorter = { ...main, source: "new" };
  assert.equal(step(trail, "back", undefined, [shorter])!.place.line, 1);
});

test("remembers cells, and not more places than anyone needs", () => {
  const notebook = newDoc("n.ccnb");
  const cell = notebook.cells![0];
  const trail = leave(noTrail, { file: notebook.id, cell: cell.id, line: 1 });
  assert.equal(step(trail, "back", undefined, [notebook])!.place.cell, cell.id);
  assert.equal(
    step(trail, "back", undefined, [{ ...notebook, cells: [] }]),
    undefined,
  );
  let long = noTrail;
  for (let line = 1; line < 200; line++)
    long = leave(long, { file: main.id, line });
  assert.equal(long.back.length, 50);
});
