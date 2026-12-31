import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { newDoc, type Doc } from "../src/model.ts";
import { harness } from "../src/tryout/harness.ts";
import { automaticRange, valuesIn, zoomRange } from "../src/tryout/ranges.ts";
import {
  functionAt,
  functionNamed,
  linesOf,
  type Reading,
} from "../src/tryout/read.ts";
import type { NumberShape } from "../src/tryout/shapes.ts";
import {
  beginning,
  partsOf,
  readGiven,
  takeAnswers,
  valueText,
  writeCalls,
} from "../src/tryout/values.ts";

const doc = (name: string, source: string): Doc => ({
  ...newDoc(name),
  name,
  source,
});
const read = (source: string, name: string, language = "c") => {
  const file = doc(`main.${language}`, source);
  return functionNamed(file, [file], name);
};
function fnOf(reading: Reading) {
  assert.ok("fn" in reading, "problem" in reading ? reading.problem : "");
  return reading.fn;
}

/** Builds with a compiler of this computer, which knows nothing of Clover Notebook. */
function answers(
  source: string,
  name: string,
  given: string[][],
  language = "c",
) {
  const fn = fnOf(read(source, name, language));
  const lines = linesOf(fn.parameters);
  const calls = given.map((texts) => {
    assert.equal(texts.length, lines.length, lines.map((l) => l.path).join());
    return texts.map((text, i) => readGiven(lines[i].shape, text)!);
  });
  const folder = mkdtempSync(join(tmpdir(), "try "));
  try {
    const path = join(folder, `main.${language}`);
    const program = join(folder, "program");
    writeFileSync(path, harness(source, fn, language !== "c"));
    const built = spawnSync(
      language === "c" ? "clang" : "clang++",
      [
        path,
        `-std=${language === "c" ? "c17" : "c++20"}`,
        "-o",
        program,
        "-lm",
      ],
      { encoding: "utf8" },
    );
    assert.equal(built.status, 0, built.stderr);
    const run = spawnSync(program, {
      input: writeCalls(calls) + "\n",
      encoding: "utf8",
    });
    assert.equal(run.status, 0, run.stderr);
    const text = run.stdout.replaceAll("\x1d", "");
    return takeAnswers(text).answers.map(({ printed, result, changed }) => ({
      printed,
      result: partsOf(result, fn.answer).map(
        ({ path, value, shape }) =>
          (path ? `${path} = ` : "") + valueText(value, shape),
      ),
      changed: changed.map((value) => valueText(value)),
    }));
  } finally {
    rmSync(folder, { recursive: true });
  }
}
const results = (...of: Parameters<typeof answers>) =>
  answers(...of).map(({ result }) => result.join("; "));

const compiler = {
  skip: spawnSync("clang++", ["--version"]).error && "needs Clang",
};

test("numbers of every kind go in and come out exactly", compiler, () => {
  assert.deepEqual(
    results("static int twice(int a) { return 2 * a; }", "twice", [
      ["21"],
      ["-4"],
    ]),
    ["42", "-8"],
  );
  assert.deepEqual(
    results("double half(double a) { return a / 2; }", "half", [
      ["3"],
      ["1e300"],
      ["0.1"],
    ]),
    ["1.5", "5e+299", "0.05"],
  );
  assert.deepEqual(
    results(
      "#include <stdint.h>\nuint64_t same(uint64_t a) { return a; }",
      "same",
      [["18446744073709551615"]],
    ),
    ["18446744073709551615"],
  );
  assert.deepEqual(
    results("char next(char a) { return a + 1; }", "next", [["'a'"]]),
    ["'b' (98)"],
  );
  assert.deepEqual(
    results("double over(double a) { return a / 0.0; }", "over", [
      ["1"],
      ["-1"],
    ]),
    ["infinity", "-infinity"],
  );
});

test("true and false are answers, and values to choose", compiler, () => {
  const source = `#include <stdbool.h>
bool is_even(int n) { return n % 2 == 0; }
_Bool both(bool a, bool b) { return a && b; }`;
  assert.deepEqual(results(source, "is_even", [["4"], ["5"]]), [
    "true",
    "false",
  ]);
  assert.deepEqual(
    results(source, "both", [
      ["1", "1"],
      ["1", "0"],
    ]),
    ["true", "false"],
  );
  const shape = fnOf(read(source, "both")).parameters[0].shape as NumberShape;
  assert.equal(shape.truth, true);
  assert.deepEqual(
    valuesIn(automaticRange(1, shape, []), shape).values,
    [0, 1],
  );
});

const shapes = `#include <stddef.h>
typedef struct { double x, y; } Point;
struct box { Point low, high; char name[8]; int sides[3]; struct box *next; };
typedef enum { RED, GREEN = 5, BLUE } Color;
Point middle(struct box b) { return (Point){(b.low.x + b.high.x) / 2, (b.low.y + b.high.y) / 2}; }
void grow(Point *p, double by) { p->x *= by; p->y *= by; }
Point *larger(Point *p) { static Point q; if (p->x < 0) return NULL; q = *p; q.x++; return &q; }
struct box same(struct box b) { return b; }
Color after(Color c) { return c == RED ? GREEN : c == GREEN ? BLUE : RED; }`;
test("structures have a line for each field", compiler, () => {
  const box = ["0", "0", "3", "4", "crate", "1, 2"];
  assert.deepEqual(
    linesOf(fnOf(read(shapes, "middle")).parameters).map(({ path }) => path),
    ["b.low.x", "b.low.y", "b.high.x", "b.high.y", "b.name", "b.sides"],
  );
  assert.deepEqual(answers(shapes, "middle", [box])[0].result, [
    "x = 1.5",
    "y = 2",
  ]);
  assert.deepEqual(answers(shapes, "same", [box])[0].result, [
    "low.x = 0",
    "low.y = 0",
    "high.x = 3",
    "high.y = 4",
    'name = "crate"',
    "sides = {1, 2, 0}",
    "next = NULL",
  ]);
  assert.deepEqual(answers(shapes, "grow", [["1", "2", "3"]])[0], {
    printed: "",
    result: [""],
    changed: ["{x = 3, y = 6}"],
  });
  assert.deepEqual(
    results(shapes, "larger", [
      ["1", "2"],
      ["-1", "2"],
    ]),
    ["x = 2; y = 2", "NULL"],
  );
});

test("an enum has names", compiler, () => {
  const [{ shape }] = linesOf(fnOf(read(shapes, "after")).parameters);
  assert.deepEqual((shape as NumberShape).choices, [
    { name: "RED", value: 0 },
    { name: "GREEN", value: 5 },
    { name: "BLUE", value: 6 },
  ]);
  assert.deepEqual(results(shapes, "after", [["0"], ["5"]]), ["GREEN", "BLUE"]);
});

test("texts and lists can be changed by the function", compiler, () => {
  const source = `#include <stdio.h>
void sort(int *a, int n) { for (int i = 0; i < n; i++) for (int j = 0; j + 1 < n; j++) if (a[j] > a[j+1]) { int t = a[j]; a[j] = a[j+1]; a[j+1] = t; } printf("sorted %d\\n", n); }
char *shout(char *s) { for (char *c = s; *c; c++) if (*c >= 'a' && *c <= 'z') *c -= 32; return s; }
double mean(const double values[], int count) { double s = 0; for (int i = 0; i < count; i++) s += values[i]; return s / count; }`;
  assert.deepEqual(answers(source, "sort", [["{3, 1, 2}", "3"]])[0], {
    printed: "sorted 3\n",
    result: [""],
    changed: ["{1, 2, 3}"],
  });
  assert.deepEqual(answers(source, "shout", [['né, "o"']])[0].result, [
    '"Né, \\"O\\""',
  ]);
  assert.deepEqual(results(source, "mean", [["1.5 2.5", "2"]]), ["2"]);
});

test("the types of C++ work too", compiler, () => {
  const source = `#include <string>
#include <vector>
#include <stdexcept>
namespace shop {
enum class Size { small, large };
struct Item { std::string name; double price = 1; };
Item cheaper(const Item &item, double by) { return {item.name + "!", item.price - by}; }
void add(std::vector<int> &all, int one) { all.push_back(one); }
std::vector<bool> flags(bool a) { return {a, !a}; }
Size other(Size s) { return s == Size::small ? Size::large : Size::small; }
int checked(int a) { if (a < 0) throw std::runtime_error("too small"); return a; }
}`;
  assert.deepEqual(results(source, "cheaper", [["tea", "3", "1"]], "cpp"), [
    'name = "tea!"; price = 2',
  ]);
  assert.deepEqual(answers(source, "add", [["1, 2", "3"]], "cpp")[0].changed, [
    "{1, 2, 3}",
  ]);
  assert.deepEqual(results(source, "flags", [["1"]], "cpp"), ["{true, false}"]);
  assert.deepEqual(results(source, "other", [["0"]], "cpp"), ["large"]);
  const fn = fnOf(read(source, "checked", "cpp"));
  assert.equal(fn.fullName, "shop::checked");
  const source2 = answersRaw(source, "checked", "-1");
  assert.deepEqual(source2, { kind: "threw", text: "too small" });
});
function answersRaw(source: string, name: string, value: string) {
  const fn = fnOf(read(source, name, "cpp"));
  const folder = mkdtempSync(join(tmpdir(), "try "));
  try {
    writeFileSync(join(folder, "a.cpp"), harness(source, fn, true));
    spawnSync("clang++", [
      "-std=c++20",
      join(folder, "a.cpp"),
      "-o",
      join(folder, "a"),
    ]);
    const { stdout } = spawnSync(join(folder, "a"), {
      input:
        writeCalls([[readGiven(linesOf(fn.parameters)[0].shape, value)!]]) +
        "\n",
      encoding: "utf8",
    });
    return takeAnswers(stdout.replaceAll("\x1d", "")).answers[0].result;
  } finally {
    rmSync(folder, { recursive: true });
  }
}

test("a function that can't be tried says why", () => {
  const problem = (source: string, name: string, language = "c") => {
    const reading = read(source, name, language);
    return "problem" in reading ? reading.problem : "it can";
  };
  assert.match(
    problem("int main(void) { return 0; }", "main"),
    /whole program/,
  );
  assert.match(
    problem("int f(void (*g)(void)) { g(); return 1; }", "f"),
    /void \(\*g\)\(void\)/,
  );
  assert.match(
    problem("int f(const char *a, ...) { return 1; }", "f"),
    /any number/,
  );
  assert.match(
    problem("#include <stdio.h>\nint f(FILE *a) { return 1; }", "f"),
    /FILE \*a/,
  );
  assert.match(problem("int f(int **a) { return 1; }", "f"), /int \*\*a/);
  assert.match(
    problem("template <class T> T f(T a) { return a; }", "f", "cpp"),
    /template/,
  );
  assert.match(
    problem("struct A { int f(int a) { return a; } };", "f", "cpp"),
    /needs an object/,
  );
  assert.match(
    problem(
      `struct a { int ${Array.from({ length: 25 }, (_, i) => `x${i}`).join(", ")}; }; int f(struct a a) { return 1; }`,
      "f",
    ),
    /more than 24/,
  );
});

test("a function is found at the caret, and its types in the headers", () => {
  const file = doc(
    "src/main.c",
    '#include "p.h"\nint f(Pair p) { return p.a; }\nint x;',
  );
  const header = doc(
    "src/p.h",
    "typedef struct pair Pair;\nstruct pair { int a, b; };",
  );
  const fn = fnOf(functionAt(file, [file, header], 25).reading);
  assert.deepEqual(
    linesOf(fn.parameters).map(({ path }) => path),
    ["p.a", "p.b"],
  );
  assert.ok(
    "problem" in functionAt(file, [file, header], file.source.length).reading,
  );
});

test("a call leads to its function, also in another file", () => {
  const other = doc("b.c", "int twice(int b) { return 2 * b; }");
  const file = doc(
    "a.c",
    "int one(int a) { return a; }\nint main(void) { return one(1) + twice(2) + size (3); }",
  );
  const at = (text: string) => {
    const found = functionAt(
      file,
      [file, other],
      file.source.lastIndexOf(text) + 1,
    );
    return "fn" in found.reading
      ? `${found.file.name}: ${found.reading.fn.name}`
      : found.reading.problem;
  };
  assert.equal(at("one(1)"), "a.c: one");
  assert.equal(at("twice"), "b.c: twice");
  // Nobody knows this one, so it is about the function around it.
  assert.match(at("size"), /whole program/);
});

test("the axis shows what the function compares its value with", () => {
  const range = (source: string, value: number) => {
    const fn = fnOf(read(source, "f"));
    const { shape, name } = fn.parameters[0];
    const { from, to } = automaticRange(
      value,
      shape as NumberShape,
      fn.comparisons.filter(({ path }) => path === name),
    );
    return [from, to];
  };
  assert.deepEqual(range("double f(double x) { return x; }", 1.5), [-10, 10]);
  assert.deepEqual(range("double f(double x) { return x; }", 30), [-60, 60]);
  assert.deepEqual(range("int f(int x) { return x; }", 5), [0, 20]);
  assert.deepEqual(range("int f(int x) { return x; }", -5), [-20, 20]);
  assert.deepEqual(range("int f(int x) { return x >= 100; }", 5), [0, 150]);
  assert.deepEqual(range("int f(int x) { return x < 0; }", 5), [-20, 20]);
  assert.deepEqual(range("int f(unsigned x) { return x <= 0; }", 5), [0, 20]);
  assert.deepEqual(
    range("int f(int x) { return x < 2147483647; }", 5),
    [0, 20],
  );
});

test("the axis takes any range and step, up to a limit", () => {
  const real = {
    kind: "number",
    type: "double",
    real: true,
    unsigned: false,
  } as const;
  const whole = { ...real, type: "int", real: false };
  assert.equal(valuesIn({ from: -10, to: 10 }, real).values.length, 161);
  assert.deepEqual(valuesIn({ from: 1, to: 5 }, whole).values, [1, 2, 3, 4, 5]);
  assert.deepEqual(
    valuesIn({ from: 0, to: 1, step: 0.25 }, real).values,
    [0, 0.25, 0.5, 0.75, 1],
  );
  assert.deepEqual(
    valuesIn({ from: 1, to: 50, step: 10 }, whole).values,
    [1, 11, 21, 31, 41],
  );
  const many = valuesIn({ from: 0, to: 1e6, step: 1 }, whole);
  assert.ok(many.values.length <= 1001 && many.larger! > 1000);
  assert.deepEqual(zoomRange({ from: 0, to: 20 }, 10, 0.5, whole), {
    from: 5,
    to: 15,
  });
  assert.deepEqual(
    zoomRange({ from: 0, to: 20 }, 10, 2, { ...whole, unsigned: true }),
    { from: 0, to: 30 },
  );
});

test("what someone types is a value or not", () => {
  const [number, list] = linesOf(
    fnOf(read("int f(int a, int *b) { return a; }", "f")).parameters,
  );
  assert.equal(readGiven(number.shape, "abc"), undefined);
  assert.equal(readGiven(number.shape, ""), undefined);
  assert.deepEqual(readGiven(number.shape, "0x10"), {
    kind: "number",
    text: "16",
    value: 16,
  });
  assert.deepEqual(readGiven(list.shape, ""), { kind: "list", items: [] });
  assert.equal(readGiven(list.shape, "1, x"), undefined);
});

test("a list begins with its length beside it", () => {
  const lines = linesOf(
    fnOf(
      read(
        "int f(int *a, int low, int high, int n, double x) { return n; }",
        "f",
      ),
    ).parameters,
  );
  assert.deepEqual(
    lines.map((_, i) => beginning(lines, i)),
    ["5, 2, 8, 1, 9, 3", "0", "5", "6", "1.5"],
  );
});
