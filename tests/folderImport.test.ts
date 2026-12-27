import assert from "node:assert/strict";
import { test } from "node:test";
import { fileBytes } from "../src/contents.ts";
import { readFolder } from "../src/folderImport.ts";
import { importPlan } from "../src/imports.ts";
import { isKept, keepFiles } from "../src/keepFiles.ts";
import { allFolders, newDoc, type Workspace } from "../src/model.ts";

const workspace = (files: Record<string, string>): Workspace => ({
  name: "Test",
  files: Object.entries(files).map(([name, source]) => newDoc(name, source)),
  tabs: [],
  active: "",
});
const folder = (files: Record<string, string | Uint8Array>) =>
  readFolder(
    Object.entries(files).map(([path, contents]) => ({
      path,
      file: new File([contents as BlobPart], path.split("/").at(-1)!),
    })),
  );
const bytes = (text: string) => new TextEncoder().encode(text);

test("a folder becomes a project without what tools and builds made", async () => {
  const batch = await folder({
    "game/main.c": "int main(void) {}",
    "game/src/list.c": "",
    "game/main.o": "x",
    "game/data/levels.zip": Uint8Array.of(80, 75, 3, 4),
    "game/.git/HEAD": "ref",
    "game/.git/config": "",
    "game/web/node_modules/a/index.js": "",
    "game/web/node_modules/b/index.js": "",
    "game/out/CMakeCache.txt": "",
    "game/out/CMakeFiles/a.txt": "",
    "game/cmake-build-debug/x.txt": "",
  });
  assert.equal(batch.name, "game");
  assert.deepEqual(
    batch.files.map(({ name }) => name),
    ["main.c", "src/list.c", "data/levels.zip"],
  );
  // A ZIP inside of it is data of the project.
  assert.deepEqual([...fileBytes(batch.files[2])], [80, 75, 3, 4]);
  assert.deepEqual(
    batch.made!.map(({ path }) => path),
    ["main.o", "web/node_modules", "out", "cmake-build-debug"],
  );
  assert.deepEqual(
    batch.skipped.map(({ path }) => path),
    [".git"],
  );
});

test("a folder keeps its name inside another project only", async () => {
  const batch = await folder({ "list/main.c": "int main(void) {}" });
  const w = workspace({ "main.c": "" });
  const both = importPlan(w, batch, "both");
  assert.deepEqual(
    both.next.files.map(({ name }) => name),
    ["main.c", "list/main.c"],
  );
  assert.equal(both.conflicts.length, 0);
  const own = importPlan(w, batch, "separate").next;
  assert.deepEqual(
    own.files.map(({ name }) => name),
    ["main.c"],
  );
  assert.equal(own.name, "list");
});

test("keeps the files that a program wrote", () => {
  const w = workspace({ "out.txt": "old", "Notes.md": "" });
  const written = [
    { name: "out.txt", data: bytes("new\r\nline") },
    { name: "logs/today/a.bin", data: Uint8Array.of(0, 255, 0) },
    { name: "notes.md", data: bytes("mine") },
    { name: "a:b", data: bytes("") },
  ];
  assert.ok(!isKept(w, written[0]));
  const next = keepFiles(w, written);
  assert.deepEqual(
    next.files.map(({ name }) => name),
    ["out.txt", "Notes.md", "logs/today/a.bin", "notes-2.md"],
  );
  // The same file with other contents, so its tab stays.
  assert.equal(next.files[0].id, w.files[0].id);
  assert.ok(isKept(next, written[0]));
  assert.ok(isKept(next, written[1]));
  assert.deepEqual(allFolders(next), ["logs", "logs/today"]);
  // Nothing else changed.
  assert.equal(next.files[1], w.files[1]);
});
