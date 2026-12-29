import assert from "node:assert/strict";
import { test } from "node:test";
import {
  expressionOf,
  findInFiles,
  replaceInFiles,
  replacer,
  type Query,
} from "../src/findInFiles.ts";
import { newDoc, type Workspace } from "../src/model.ts";

const workspace = (files: Record<string, string>): Workspace => ({
  name: "Test",
  files: Object.entries(files).map(([name, source]) => newDoc(name, source)),
  tabs: [],
  active: "",
});
const query = (text: string, more: Partial<Query> = {}): Query => ({
  text,
  matchCase: false,
  wholeWord: false,
  pattern: false,
  ...more,
});
const places = (w: Workspace, q: Query, limit = 99) =>
  findInFiles(w.files, expressionOf(q)!, limit).found.map(
    ({ doc, line, col, text }) => `${doc.name}:${line}:${col} ${text}`,
  );

test("finds every match with its place", () => {
  const w = workspace({
    "a.c": "int sum;\n\n  Sum = sum + sums;\n",
    "b.c": "été sum_all",
  });
  assert.deepEqual(places(w, query("sum")), [
    "a.c:1:5 sum",
    "a.c:3:3 Sum",
    "a.c:3:9 sum",
    "a.c:3:15 sum",
    "b.c:1:5 sum",
  ]);
  assert.deepEqual(places(w, query("Sum", { matchCase: true })), [
    "a.c:3:3 Sum",
  ]);
  assert.deepEqual(places(w, query("sum", { wholeWord: true })), [
    "a.c:1:5 sum",
    "a.c:3:3 Sum",
    "a.c:3:9 sum",
  ]);
  // Letters with accents belong to a word too.
  assert.deepEqual(places(w, query("t", { wholeWord: true })), []);
  assert.deepEqual(places(w, query("s\\w+s\\b", { pattern: true })), [
    "a.c:3:15 sums",
  ]);
  assert.equal(findInFiles(w.files, /sum/gi, 2).more, true);
  assert.equal(findInFiles(w.files, /sum/gi, 5).more, false);
});

test("takes signs as they are, except in a pattern", () => {
  const w = workspace({ "a.c": "a[i]->x (*p) $1 a.b" });
  assert.deepEqual(places(w, query("[i]->")), ["a.c:1:2 [i]->"]);
  assert.deepEqual(places(w, query("(*p)", { wholeWord: true })), [
    "a.c:1:9 (*p)",
  ]);
  assert.deepEqual(places(w, query("a.b", { pattern: true })), [
    "a.c:1:17 a.b",
  ]);
  assert.deepEqual(places(w, query("x*", { pattern: true })), ["a.c:1:7 x"]);
  assert.throws(() => expressionOf(query("(", { pattern: true })));
  assert.equal(expressionOf(query("")), undefined);
  const { workspace: next } = replaceInFiles(w, query("(*p)"), "$1\\n$&");
  assert.equal(next.files[0].source, "a[i]->x $1\\n$& $1 a.b");
});

test("replaces everywhere, in one file or at one place", () => {
  const w = workspace({ "a.c": "x x\nx", "b.c": "x", "c.c": "y" });
  const all = replaceInFiles(w, query("x"), "long");
  assert.equal(all.count, 4);
  assert.deepEqual(
    all.workspace.files.map(({ source }) => source),
    ["long long\nlong", "long", "y"],
  );
  // Files without a match stay the same objects, so nothing else is done.
  assert.equal(all.workspace.files[2], w.files[2]);
  assert.equal(replaceInFiles(w, query("z"), "long").workspace, w);

  const one = replaceInFiles(w, query("x"), "", { file: w.files[0].id });
  assert.deepEqual(
    one.workspace.files.map(({ source }) => source),
    [" \n", "x", "y"],
  );
  const { found } = findInFiles(w.files, /x/g, 9);
  const place = replaceInFiles(w, query("x"), "z", { match: found[1] });
  assert.equal(place.workspace.files[0].source, "x z\nx");
  // The file changed since it was listed, and something else is there.
  const changed = workspace({ "a.c": "ax x" });
  changed.files[0].id = w.files[0].id;
  assert.equal(
    replaceInFiles(changed, query("x"), "z", { match: found[1] }).count,
    0,
  );
});

test("a pattern can use its groups in the new text", () => {
  const w = workspace({ "a.c": "set(a, 1);\nset(b, 22);" });
  const q = query("set\\((?<name>\\w), (\\d+)\\)", { pattern: true });
  const next = (text: string) =>
    replaceInFiles(w, q, text).workspace.files[0].source.split(";")[0];
  assert.equal(next("$1 = $2"), "a = 1");
  assert.equal(next("$<name>$20$$$&"), "a10$set(a, 1)");
  assert.equal(next("$1\\n\\t$3"), "a\n\t$3");
  const { found } = findInFiles(w.files, expressionOf(q)!, 9);
  assert.equal(replacer(q, "$1 = $2")(found[1].found), "b = 22");
});

test("replaces in the cells of a notebook and leaves other cells alone", () => {
  const w = workspace({});
  const cell = (id: string, source: string) =>
    ({ id, kind: "code", source }) as const;
  w.files = [
    {
      id: "n",
      name: "n.ccnb",
      source: "",
      cells: [cell("a", "int x;"), cell("b", "int y;"), cell("c", "x = 1;")],
    },
    { id: "bin", name: "x.bin", source: "", bytes: Uint8Array.of(120) },
  ];
  const { workspace: next, count } = replaceInFiles(w, query("x"), "z");
  assert.equal(count, 2);
  const cells = next.files[0].cells!;
  assert.deepEqual(
    cells.map(({ source }) => source),
    ["int z;", "int y;", "z = 1;"],
  );
  assert.equal(next.files[1], w.files[1]);
});
