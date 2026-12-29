import test from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error The package has no types.
import { createToolchain } from "@live-codes/clang-wasm/toolchain";
import { languageNames, type Language } from "../src/language.ts";
import { cppStandards, defaults, standards } from "../src/model.ts";
import {
  gnuExamples,
  gnuShortcut,
} from "../src/workbench/setup/gnuExamples.ts";
import {
  choicesFor,
  isGnu,
  standardOf,
  type Id,
} from "../src/workbench/setup/standards.ts";

const toolchain = await createToolchain();
const programs: Record<Language, string> = {
  c: `#include <math.h>
double f(double r) { ${gnuExamples.c.code} return area; }`,
  "c++": `int f(int a) { ${gnuExamples["c++"].code} return b; }`,
};
async function compiles(
  language: Language,
  standard: Id,
  code = programs[language],
) {
  const { error } = await toolchain.captureCompilerOutput(() =>
    toolchain.runtime.compile({
      language: language === "c" ? "C" : "CPP",
      input: language === "c" ? "main.c" : "main.cpp",
      code,
      obj: "main.o",
      workspaceFiles: [],
      compileArgs: ["-fgnuc-version=4.2.1", "-std=" + standard],
    }),
  );
  return !error;
}

test("the examples for the GNU extensions only compile with them", async () => {
  for (const id of standards)
    assert.equal(await compiles("c", id), isGnu(id), id);
  for (const id of cppStandards)
    assert.equal(await compiles("c++", id), isGnu(id), id);
});

test("the shortcut for several values compiles with and without them", async () => {
  const code = `int f(int a) { switch (a) { ${gnuShortcut.code} return 1; } return 0; }`;
  for (const id of standards) assert.ok(await compiles("c", id, code), id);
  for (const id of cppStandards) assert.ok(await compiles("c++", id, code), id);
});

test("the setup recommends the standard that new people start with", () => {
  for (const language of Object.keys(languageNames) as Language[]) {
    const start = standardOf(defaults, language);
    for (const current of [start, language === "c" ? "gnu90" : "gnu++98"])
      assert.deepEqual(
        choicesFor(language, current as Id)
          .filter(({ recommended }) => recommended)
          .map(({ id }) => id),
        [start],
      );
  }
});
