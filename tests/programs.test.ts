import assert from "node:assert/strict";
import { test } from "node:test";
import { newDoc, type Workspace } from "../src/model.ts";
import { changePrograms, changeProject } from "../src/project/changeProject.ts";
import { readProjectFile } from "../src/project/projectFile.ts";
import { applyUpdates, pathUpdates } from "../src/references/update.ts";
import {
  chosenProgram,
  programName,
  programsOf,
} from "../src/project/programs.ts";

const workspace = (files: Record<string, string>): Workspace => ({
  name: "Test",
  files: Object.entries(files).map(([name, source]) => newDoc(name, source)),
  tabs: [],
  active: "",
});
const text = (w: Workspace, path: string) =>
  w.files.find(({ name }) => name === path)?.source;
const main = "int main(void) { return 0; }\n";

test("reads the programs of CMake and finds how each starts", () => {
  const w = workspace({
    "CMakeLists.txt": `add_executable(app src/list.c src/start.c)
add_executable(tests tests/test_list.c src/list.c)
add_library(list src/list.c)
add_executable(gone missing.c)`,
    "src/list.c": "int size(void) { return 1; }",
    "src/start.c": main,
    "tests/test_list.c": main,
  });
  assert.deepEqual(programsOf(w.files), [
    { name: "app", main: "src/start.c", args: "" },
    { name: "tests", main: "tests/test_list.c", args: "" },
  ]);
});

test("keeps programs in clover-project.json, with paths from its folder", () => {
  const w = workspace({
    "game/CMakeLists.txt": "include_directories(inc)",
    "game/inc/a.h": "",
    "game/main.c": main,
    "game/level.txt": "1 2",
  });
  const programs = [
    { name: "game", main: "game/main.c", args: "-v", input: "game/level.txt" },
    { name: "quiet", main: "game/main.c", args: "" },
  ];
  const next = changePrograms(w, programs);
  assert.deepEqual(JSON.parse(text(next, "game/clover-project.json")!), {
    programs: [
      { name: "game", main: "main.c", arguments: "-v", input: "level.txt" },
      { name: "quiet", main: "main.c" },
    ],
  });
  assert.deepEqual(programsOf(next.files), programs);
  assert.equal(chosenProgram(next), undefined);
  assert.equal(
    chosenProgram({ ...next, program: "quiet" })?.doc.name,
    "game/main.c",
  );
  assert.equal(chosenProgram({ ...next, program: "other" }), undefined);

  // Other settings of the same file stay, whichever of them changes.
  const both = changeProject(next, "game/main.c", {
    include: ["game/inc"],
    defines: ["FAST"],
  });
  assert.deepEqual(programsOf(both.files), programs);
  const none = changePrograms(both, []);
  assert.deepEqual(JSON.parse(text(none, "game/clover-project.json")!), {
    defines: { FAST: true },
  });
});

test("does not write down what the build file says, and keeps unknown fields", () => {
  const w = workspace({
    "CMakeLists.txt": "add_executable(app main.c)",
    "main.c": main,
  });
  assert.equal(changePrograms(w, programsOf(w.files)), w);
  const own = workspace({
    "clover-project.json": `{"programs": [{"name": "a", "main": "main.c", "color": "red"}]}`,
    "main.c": main,
  });
  const next = changePrograms(own, [{ name: "b", main: "main.c", args: "" }]);
  assert.deepEqual(JSON.parse(text(next, "clover-project.json")!).programs, [
    { color: "red", name: "b", main: "main.c" },
  ]);
});

test("explains what is wrong with a list of programs", () => {
  for (const wrong of [
    `{"programs": "main.c"}`,
    `{"programs": [{"name": "a"}]}`,
    `{"programs": [{"name": "a", "main": "a.c", "arguments": ["x"]}]}`,
    `{"programs": [{"name": "a", "main": "a.c"}, {"name": "a", "main": "b.c"}]}`,
  ])
    assert.throws(() => readProjectFile(wrong), /"programs" must be a list/);
});

test("names a new program after its file", () => {
  assert.equal(programName("src/bench.cpp", []), "bench");
  assert.equal(
    programName("bench.c", [{ name: "bench", main: "a.c", args: "" }]),
    "bench-2",
  );
});

test("a renamed main file or input stays part of its program", () => {
  const w = workspace({
    "clover-project.json": `{"programs": [{"name": "a", "main": "src/main.c", "input": "data/in.txt"}]}`,
    "src/main.c": main,
    "data/in.txt": "1",
  });
  for (const [from, to] of [
    ["src/main.c", "src/start.c"],
    ["data/in.txt", "data/level.txt"],
  ]) {
    const moved = {
      ...w,
      files: w.files.map((doc) =>
        doc.name === from ? { ...doc, name: to } : doc,
      ),
    };
    const next = applyUpdates(moved, pathUpdates(w, moved));
    const [program] = programsOf(next.files);
    assert.ok([program.main, program.input].includes(to));
  }
});
