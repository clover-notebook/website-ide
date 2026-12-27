import assert from "node:assert/strict";
import test from "node:test";
import { smallestChange } from "../editors/vscode/src/smallestChange.ts";
import {
  changesFor,
  fromBase64,
  hostWorkspace,
  withFiles,
  withText,
} from "../src/host/project.ts";
import type { HostFile } from "../src/host/protocol.ts";
import { newDoc, serialize, type Doc } from "../src/model.ts";
import { renameFile } from "../src/workspace.ts";

const file = (path: string, text: string): HostFile => ({
  path,
  base64: btoa(text),
});
const notebook = (...sources: string[]) =>
  JSON.stringify({
    format: "clover-c-notebook",
    version: 1,
    cells: sources.map((source) => ({ kind: "code", source })),
  });
const sources = (doc: Doc) => doc.cells!.map(({ source }) => source);
const ids = (doc: Doc) => doc.cells!.map(({ id }) => id);
const nobody = () => false;

test("a notebook opens with the files of its project", () => {
  const w = hostWorkspace("src/a.ccnb", notebook("int x;"), [
    file("src/a.h", "int a;"),
    file("bad:name.h", ""),
    file("src/a.ccnb", "older"),
  ]);
  assert.deepEqual(
    w.files.map(({ name }) => name),
    ["src/a.ccnb", "src/a.h"],
  );
  assert.equal(w.active, w.files[0].id);
  assert.deepEqual(sources(w.files[0]), ["int x;"]);
});

test("an empty file is an empty notebook, and a damaged one is text", () => {
  assert.equal(hostWorkspace("a.ccnb", "\n", []).files[0].cells!.length, 1);
  const damaged = hostWorkspace("a.ccnb", "{ <<<<<<<", []).files[0];
  assert.equal(damaged.cells, undefined);
  assert.equal(damaged.source, "{ <<<<<<<");
});

test("a name that Clover can't have still opens", () => {
  const [doc] = hostWorkspace("what?.cppcnb", notebook("1;"), []).files;
  assert.equal(doc.name, "notebook.cppcnb");
});

test("cells keep their id when the text changes elsewhere", () => {
  const [old] = hostWorkspace("a.ccnb", notebook("a", "b", "c"), []).files;
  const [a, b, c] = ids(old);
  const inserted = withText(old, notebook("new", "a", "b", "c"));
  assert.deepEqual(ids(inserted).slice(1), [a, b, c]);
  assert.equal(new Set(ids(inserted)).size, 4);
  const edited = withText(old, notebook("a", "b2", "c"));
  assert.deepEqual(ids(edited), [a, b, c]);
  assert.deepEqual(sources(edited), ["a", "b2", "c"]);
  assert.deepEqual(ids(withText(old, notebook("c", "a"))).length, 2);
  // A merge conflict makes it unreadable for a while.
  const broken = withText(old, "<<<<<<<");
  assert.equal(broken.id, old.id);
  assert.deepEqual(sources(withText(broken, notebook("a"))), ["a"]);
});

test("cells never share an id", () => {
  const letters = ["a", "b", "c", "d"];
  const some = () =>
    Array.from(
      { length: Math.floor(Math.random() * 7) + 1 },
      () => letters[Math.floor(Math.random() * 4)],
    );
  for (let i = 0; i < 500; i++) {
    const [old] = hostWorkspace("a.ccnb", notebook(...some()), []).files;
    const wanted = some();
    const next = withText(old, notebook(...wanted));
    assert.deepEqual(sources(next), wanted);
    assert.equal(new Set(ids(next)).size, wanted.length);
  }
});

test("other files follow the project", () => {
  const w = hostWorkspace("a.ccnb", notebook("1;"), [
    file("same.h", "1"),
    file("changed.h", "1"),
    file("gone.h", "1"),
  ]);
  const next = withFiles(
    w,
    w.active,
    [file("same.h", "1"), file("changed.h", "2"), file("new.h", "3")],
    ["gone.h"],
  );
  assert.deepEqual(
    next.files.map(({ name }) => name),
    ["a.ccnb", "same.h", "changed.h", "new.h"],
  );
  // The same document, so that nothing looks changed.
  assert.equal(next.files[1], w.files[1]);
  assert.equal(next.files[2].id, w.files[2].id);
  assert.equal(next.files[2].source, "2");
});

test("only what Clover changed goes to the other editor", () => {
  const w = hostWorkspace("a.ccnb", notebook("1;"), [file("a.h", "1")]);
  const [doc, header] = w.files;
  const context = { notebook: doc.id, shown: doc.id, theirs: nobody };
  const added = newDoc("out.txt", "é");
  const changed = { ...header, source: "2" };
  const messages = changesFor(
    w.files,
    [{ ...doc, cells: [] }, changed, added],
    { ...context, shown: added.id },
  );
  assert.deepEqual(
    messages.map((message) =>
      message.type === "write"
        ? [
            message.path,
            new TextDecoder().decode(fromBase64(message.base64)),
            message.created,
            message.show,
          ]
        : message.type,
    ),
    [
      ["a.h", "2", false, false],
      ["out.txt", "é", true, true],
    ],
  );
  assert.deepEqual(
    changesFor(w.files, [doc, changed], {
      ...context,
      theirs: (doc) => doc === changed,
    }),
    [],
  );
  // Clover never deletes a file of the project.
  assert.deepEqual(changesFor(w.files, [doc], context), []);
  const renamed = renameFile(w, doc.id, "a.cppcnb");
  assert.deepEqual(changesFor(w.files, renamed.files, context), [
    { type: "rename", path: "a.ccnb", to: "a.cppcnb" },
  ]);
});

test("a change of the file is as small as it can be", () => {
  const apply = (from: string, to: string) => {
    const change = smallestChange(from, to);
    if (!change) return from;
    return from.slice(0, change.from) + change.text + from.slice(change.to);
  };
  assert.equal(smallestChange("a\r\nb", "a\nb"), undefined);
  assert.deepEqual(smallestChange("one two three", "one 2 three"), {
    from: 4,
    to: 7,
    text: "2",
  });
  const pieces = ["a", "b", "\n", "😀", "😃", "\n\n"];
  const some = () =>
    Array.from(
      { length: Math.floor(Math.random() * 6) },
      () => pieces[Math.floor(Math.random() * 6)],
    ).join("");
  for (let i = 0; i < 3000; i++) {
    const [before, after] = [some(), some()];
    assert.equal(apply(before, after), after);
    const windows = before.replaceAll("\n", "\r\n");
    if (!windows.includes("\r\n")) continue;
    assert.equal(apply(windows, after), after.replaceAll("\n", "\r\n"));
    const change = smallestChange(windows, after);
    if (change)
      for (const at of [change.from, change.to])
        assert.ok(!/\r$/.test(windows.slice(0, at)) || windows[at] !== "\n");
  }
});

test("a saved notebook reads back the same", () => {
  const [doc] = hostWorkspace("a.ccnb", notebook("a", "b"), []).files;
  assert.deepEqual(sources(withText(doc, serialize(doc))), ["a", "b"]);
});
