import assert from "node:assert/strict";
import test from "node:test";
import { counterpart } from "../src/counterpart.ts";
import { newDoc, type Workspace } from "../src/model.ts";
import {
  closeSide,
  fileBeside,
  openBeside,
  toggleSides,
} from "../src/sideBySide.ts";
import { closeTabs, deleteFiles, openTabs } from "../src/workspace.ts";

const docs = (...names: string[]) => names.map((name) => newDoc(name, ""));
const start = (...names: string[]): Workspace => {
  const files = docs(...names);
  return { name: "Test", files, tabs: [files[0].id], active: files[0].id };
};
// The names on the left and on the right, with a star at the active one.
function shown(w: Workspace) {
  const name = (id: string) => w.files.find((f) => f.id === id)?.name ?? "";
  const other = fileBeside(w);
  const active = name(w.active) + "*";
  if (!other) return active;
  return (w.beside!.first ? [other.name, active] : [active, other.name]).join(
    " | ",
  );
}

test("opens files side by side and goes between them", () => {
  let w = start("a.c", "b.c", "c.c");
  const [a, b, c] = w.files;
  w = openBeside(w, b);
  assert.equal(shown(w), "a.c | b.c*");
  // Neither file changes place.
  w = openTabs(w, a);
  assert.equal(shown(w), "a.c* | b.c");
  // Another file replaces the one in use.
  w = openTabs(w, c);
  assert.equal(shown(w), "c.c* | b.c");
  assert.equal(shown(openBeside(w, a)), "c.c | a.c*");
  assert.equal(shown(openBeside(openTabs(w, b), a)), "a.c* | b.c");
  assert.equal(shown(openBeside(w, b)), "c.c | b.c*");
  assert.equal(shown(closeSide(w, c)), "b.c*");
  assert.equal(shown(closeSide(w, b)), "c.c*");
});

test("a file on show can be moved beside the one before it", () => {
  let w = start("a.c", "b.c");
  assert.equal(openBeside(w, w.files[0]), w);
  w = openTabs(openTabs(w, w.files[0]), w.files[1]);
  assert.equal(shown(openBeside(w, w.files[1])), "a.c | b.c*");
});

test("closing or deleting one of two files leaves the other", () => {
  const w = openBeside(start("a.c", "b.c", "c.c"), docs("x")[0]);
  assert.equal(fileBeside({ ...w, beside: { file: "gone" } }), undefined);
  let two = start("a.c", "b.c", "c.c");
  const [a, b, c] = two.files;
  two = openBeside(openTabs(openTabs(two, c), a), b);
  assert.equal(shown(closeTabs(two, [b])), "a.c*");
  assert.equal(closeTabs(two, [b]).beside, undefined);
  assert.equal(shown(closeTabs(two, [a])), "b.c*");
  assert.equal(shown(closeTabs(two, [c])), "a.c | b.c*");
  assert.equal(shown(closeTabs(two, [a, b])), "c.c*");
  assert.equal(shown(deleteFiles(two, [a])), "b.c*");
});

test("the second file is the header or the source, or else the last one", () => {
  let w = start("src/list.c", "main.c", "include/list.h", "notes.md");
  const [list, main] = w.files;
  assert.equal(shown(toggleSides(w)), "src/list.c* | include/list.h");
  assert.equal(shown(toggleSides(toggleSides(w))), "src/list.c*");
  w = openTabs(openTabs(w, list), main);
  assert.equal(shown(toggleSides(w)), "main.c* | src/list.c");
  const alone = start("a.c");
  assert.equal(toggleSides(alone), alone);
});

test("finds the nearest header or source of the same name", () => {
  const files = docs(
    "a/list.h",
    "b/list.h",
    "b/list.c",
    "b/deep/list.md",
    "queue.hpp",
    "src/queue.cpp",
    "src/table.c",
    "src/table.cpp",
  );
  const other = (name: string) =>
    counterpart(
      files.find((f) => f.name === name)!,
      files,
    )?.name;
  assert.equal(other("b/list.c"), "b/list.h");
  assert.equal(other("a/list.h"), "b/list.c");
  assert.equal(other("queue.hpp"), "src/queue.cpp");
  assert.equal(other("src/table.c"), undefined);
  assert.equal(other("b/deep/list.md"), undefined);
});
