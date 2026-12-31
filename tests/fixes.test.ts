import test from "node:test";
import assert from "node:assert/strict";
// @ts-expect-error The package has no types.
import { createToolchain } from "@live-codes/clang-wasm/toolchain";
import {
  applyChanges,
  fixed,
  placeForInclude,
  withFixes,
} from "../src/fixes/fixes.ts";
import { includeFor, loadHeaderNames } from "../src/fixes/headerFor.ts";
import { cell, newDoc, type Doc } from "../src/model.ts";
import { diagnostics, planNotebook, type Problem } from "../src/notebook.ts";

await loadHeaderNames();
const toolchain = await createToolchain();
async function problemsOf(root: Doc, files: Doc[] = [root]) {
  const cpp = root.name.endsWith("cpp") || root.name.endsWith("cppcnb");
  const code = root.cells ? planNotebook(root.cells).source : root.source;
  const { raw } = await toolchain.captureCompilerOutput(() =>
    toolchain.runtime
      .compile({
        language: cpp ? "CPP" : "C",
        input: root.cells ? "main.c" : root.name,
        code,
        obj: "main.o",
        workspaceFiles: files
          .filter((file) => file !== root)
          .map((file) => ({ path: file.name, content: file.source })),
        compileArgs: [
          "-fgnuc-version=4.2.1",
          cpp ? "-std=c++23" : "-std=c17",
          "-Wall",
          "-fdiagnostics-parseable-fixits",
        ],
      })
      .catch(() => {}),
  );
  const { text, problems } = diagnostics(raw, code);
  assert.doesNotMatch(text, /fix-it/);
  return withFixes(problems, root, files);
}
const file = (name: string, source: string): Doc => ({
  ...newDoc(name),
  source,
});
const labels = (problems: Problem[]) =>
  problems.flatMap(({ fixes = [] }) => fixes.map(({ label }) => label));

// Takes the first fix again and again, as someone who trusts them would.
async function repair(name: string, source: string, others: Doc[] = []) {
  let doc = file(name, source);
  const taken: string[] = [];
  for (let step = 0; step < 30; step++) {
    const problems = await problemsOf(doc, [doc, ...others]);
    const fix = problems.find(({ fixes }) => fixes?.length)?.fixes![0];
    if (!fix)
      return {
        source: doc.source,
        taken,
        left: problems.map(({ message }) => message),
      };
    taken.push(fix.label);
    doc = { ...doc, source: fixed(doc.source, fix)! };
  }
  throw Error("It never ends: " + taken.join(", "));
}

test("a broken C program works after its fixes", async () => {
  const { source, left } = await repair(
    "main.c",
    `// Prints things.

struct size { int width; }
int main(void) {
  const char *text = "é"; int x = 3
  long y = 4;
  printf("é %d\\n", y);
  size_t n = strlen(text);
  printf("%d %d", n, x);
  if (x = 4) return 1;
  double r = sqrt(2.0);
  uint8_t b = 1;
  bool ok = INT_MAX > 3 && b && r > 1;
  struct size s; struct size *p = &s;
  p.width = ok;
  scanf("%d", x);
  float f; scanf("%lf", &f);
  FILE *out = fopen("a", "w"); assert(out != NULL);
  return s.width
}
`,
  );
  assert.deepEqual(left, []);
  assert.equal(
    source,
    `// Prints things.
#include <stdio.h>
#include <string.h>
#include <math.h>
#include <stdint.h>
#include <stdbool.h>
#include <limits.h>
#include <assert.h>

struct size { int width; };
int main(void) {
  const char *text = "é"; int x = 3;
  long y = 4;
  printf("é %ld\\n", y);
  size_t n = strlen(text);
  printf("%zu %d", n, x);
  if (x == 4) return 1;
  double r = sqrt(2.0);
  uint8_t b = 1;
  bool ok = INT_MAX > 3 && b && r > 1;
  struct size s; struct size *p = &s;
  p->width = ok;
  scanf("%d", &x);
  float f; scanf("%f", &f);
  FILE *out = fopen("a", "w"); assert(out != NULL);
  return s.width;
}
`,
  );
});

test("a broken C++ program works after its fixes", async () => {
  const { source, left } = await repair(
    "main.cpp",
    `#include <iostream>

class Shape { public: int sides = 3; }
int main() {
  std::vector<int> v;
  std::sort(v.begin(), v.end());
  cout << "a";
  std::strin s;
  auto n = std::make_unique<int>(3)
  std::int64_t big = INT_MAX;
  Shape shape;
  printf("%d", 3L);
  return shape->sides + v.size() + s.size() + *n + big;
}
`,
  );
  assert.deepEqual(left, []);
  assert.equal(
    source,
    `#include <iostream>
#include <vector>
#include <algorithm>

class Shape { public: int sides = 3; };
int main() {
  std::vector<int> v;
  std::sort(v.begin(), v.end());
  std::cout << "a";
  std::string s;
  auto n = std::make_unique<int>(3);
  std::int64_t big = INT_MAX;
  Shape shape;
  printf("%ld", 3L);
  return shape.sides + v.size() + s.size() + *n + big;
}
`,
  );
});

test("a name of the project gets the header of the project", async () => {
  const header = file("src/list.h", "#pragma once\nint list_add(int value);\n");
  const main = file("src/main.c", "int main(void) { return list_add(3); }\n");
  assert.deepEqual(labels(await problemsOf(main, [main, header])), [
    'Add #include "list.h"',
  ]);
  const at = (name: string, path: string) =>
    includeFor("list_add", file(name, ""), [{ ...header, name: path }], "");
  assert.equal(at("src/main.c", "include/list.h"), '#include "list.h"');
  assert.equal(at("src/main.c", "other/list.h"), '#include "../other/list.h"');
  assert.equal(at("main.c", "other/list.h"), '#include "other/list.h"');
});

test("a name of an included library gets its header", () => {
  const cpp = file("main.cpp", "auto data = nlohmann::json::parse(text);");
  assert.equal(
    includeFor("nlohmann", cpp, [cpp], cpp.source),
    "#include <nlohmann/json.hpp>",
  );
  assert.equal(includeFor("Eigen", cpp, [cpp], cpp.source), undefined);
  const c = file("main.c", "");
  const header = (name: string) => includeFor(name, c, [c], "");
  assert.equal(header("cpSpaceNew"), "#include <chipmunk/chipmunk.h>");
  assert.equal(header("cpu_count"), undefined);
  assert.equal(header("nsvgRasterize"), '#include "nanosvgrast.h"');
  assert.equal(header("HASH_FIND_INT"), '#include "uthash.h"');
});

test("fixes are in the right line of the right cell", async () => {
  const notebook: Doc = {
    ...newDoc("note.ccnb"),
    cells: [
      cell("markdown", "Notes"),
      cell("code", "int a = 1;\nint b = 2;"),
      cell("code", 'a = 2;\nlong c = 3\nprintf("%d", c);'),
    ],
  };
  const [semicolon] = (await problemsOf(notebook))[0].fixes!;
  assert.equal(semicolon.part, notebook.cells![2].id);
  const repaired = fixed(notebook.cells![2].source, semicolon)!;
  assert.equal(repaired, 'a = 2;\nlong c = 3;\nprintf("%d", c);');
  notebook.cells![2] = { ...notebook.cells![2], source: repaired };
  const [format] = (await problemsOf(notebook))[0].fixes!;
  assert.equal(format.label, "Change %d to %ld");
  assert.equal(
    fixed(repaired, format),
    'a = 2;\nlong c = 3;\nprintf("%ld", c);',
  );
});

test("a fix still fits when the text around it changed, but not at its place", () => {
  const fix = {
    label: "",
    doc: "",
    part: "",
    source: "one\ntwo\nthree\n",
    changes: [{ from: 7, to: 7, insert: ";" }],
  };
  assert.equal(fixed("one\ntwo\nthree\n", fix), "one\ntwo;\nthree\n");
  assert.equal(fixed("one and\ntwo\nthree\n", fix), "one and\ntwo;\nthree\n");
  assert.equal(fixed("one\ntwo\nthree four\n", fix), "one\ntwo;\nthree four\n");
  assert.equal(fixed("one\ntwo;\nthree\n", fix), undefined);
  assert.equal(fixed("one\ntw\nthree\n", fix), undefined);
  // Between two others that were just used.
  assert.equal(fixed("one 1\ntwo\nthree 3\n", fix), "one 1\ntwo;\nthree 3\n");
  const include = { ...fix, changes: [{ from: 4, to: 4, insert: "+\n" }] };
  assert.equal(fixed("one\ntwo;\nthree\n", include), "one\n+\ntwo;\nthree\n");
});

test("a new include goes below the others and never into an #if", () => {
  const put = (source: string) =>
    applyChanges(source, [
      {
        ...{ from: placeForInclude(source).at },
        to: placeForInclude(source).at,
        insert: "+\n",
      },
    ]);
  assert.equal(put("int x;\n"), "+\nint x;\n");
  assert.equal(
    put("/* About\n it */\n\nint x;\n"),
    "/* About\n it */\n+\n\nint x;\n",
  );
  assert.equal(
    put("#ifndef A_H\n#define A_H\nint x;\n#endif\n"),
    "#ifndef A_H\n#define A_H\n+\nint x;\n#endif\n",
  );
  assert.equal(
    put(
      "#pragma once\n#include <a.h>\n#ifdef _WIN32\n#include <b.h>\n#endif\nint x;\n",
    ),
    "#pragma once\n#include <a.h>\n+\n#ifdef _WIN32\n#include <b.h>\n#endif\nint x;\n",
  );
  assert.equal(
    put('#include <a.h>\nint x;\n#include "data.inc"\n'),
    '#include <a.h>\n+\nint x;\n#include "data.inc"\n',
  );
});
