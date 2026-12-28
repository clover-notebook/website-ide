// Compares the parts written in C++ with those of the website, which decide.
//   g++ -std=c++17 -o core tests/core.cpp src/core/*.cpp
//   CORE=./core node --test tests/core.test.mjs
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { test } from "node:test";
import { decodeNotebook, serialize } from "../../../src/model.ts";
import { diagnostics, planNotebook } from "../../../src/notebook.ts";
import { chartRecorder } from "../../../src/runtime/chartRecorder.ts";

const core = resolve(process.env.CORE ?? "core");
const call = (args, input) =>
  execFileSync(core, args.map(String), {
    input,
    encoding: "utf8",
    maxBuffer: 1 << 28,
  });
const here = (path) => new URL(path, import.meta.url);
const website = (source) => serialize({ name: "a.ccnb", ...decodeNotebook(source) });
const file = (cells, more = {}) =>
  JSON.stringify({ format: "clover-c-notebook", version: 1, ...more, cells });

const signals = readFileSync(here("../../../src/signals.ccnb"), "utf8");
const everything = file(
  [
    { kind: "markdown", source: "# Título \u2028 😀 \ud800 \u0001\u007f\t\"\\/" },
    { kind: "declarations", source: "#include <math.h>\nint twice(int n) { return 2 * n; }" },
    {
      kind: "code",
      source: "int n = 21;",
      output: {
        text: "42\n",
        series: [{ name: "a", points: [[0, 1e21], [1.5e-7, -0]] }],
        charts: [
          { x: "x", title: "t", kind: "bars", labels: ["a", "b"], series: [{ name: "s", values: [1, null] }] },
          { kind: "histogram", bins: 4, series: [{ name: "s", values: [1, 2.25] }] },
          { kind: "heatmap", name: "h", columns: 2, values: [1, null, 3, 4] },
          { kind: "lines", series: [] },
        ],
        pictures: [{ title: "p", width: 1, height: 1, png: "iVBORw0KGgoAAA==" }],
        error: true,
        stale: true,
        unknown: 1,
      },
    },
    { kind: "code", source: 'printf("%d", twice(n));\n#include <time.h>\n  # include "own.h"\n', output: { text: "", series: [] } },
  ],
  { executionMode: "top-to-bottom" },
);

test("writes notebooks exactly as the website", () => {
  for (const source of [signals, everything, file([]), "\ufeff" + signals])
    assert.equal(call(["format"], source), website(source.replace("\ufeff", "")));
  const cpp = file([{ kind: "code", source: "" }], { language: "c++" });
  assert.equal(call(["format"], cpp), website(cpp));
});

test("leaves out pictures that don't fit", () => {
  const png = "iVBORw0KGgo" + "A".repeat(900_000);
  const pictures = Array.from({ length: 4 }, (_, i) => ({ title: String(i), width: 1, height: 1, png }));
  const source = file([{ kind: "code", source: "", output: { text: "", series: [], pictures } }]);
  assert.equal(call(["format"], source), website(source));
});

test("refuses what isn't a notebook", () => {
  for (const source of ["", "{", "[]", "{}", "null", '{"format":"clover-c-notebook","version":2,"cells":[]}',
    file([{ kind: "code" }]), file([{ kind: "other", source: "" }]), file([], { executionMode: "x" }),
    file(Array(201).fill({ kind: "code", source: "" })), signals + "x", signals.slice(0, -3)]) {
    assert.throws(() => decodeNotebook(source));
    assert.equal(spawnSync(core, ["format"], { input: source }).status, 1, source.slice(0, 80));
  }
});

test("writes numbers as JavaScript", () => {
  const numbers = [0, -0, 1, -1.5, 0.1, 1e20, 123456789012345680000, 1e21, 1.25e22, 1e-6, 1.5e-6, 1e-7, 5e-324, 1.7976931348623157e308];
  let seed = 1;
  for (let i = 0; i < 20000; i++) {
    seed = (seed * 48271) % 2147483647;
    numbers.push((seed / 7919) * 10 ** ((seed % 60) - 30));
  }
  assert.deepEqual(call(["numbers"], JSON.stringify(numbers)).trim().split("\n"), numbers.map((n) => JSON.stringify(n)));
});

test("makes the same program of the cells", () => {
  for (const language of ["c", "c++"])
    for (const mode of ["free", "top-to-bottom"])
      for (const livesOn of [true, false])
        for (const [selected, history] of [[-1, []], [3, []], [3, [1, 2, 2]], [1, [1, 2]], [2, [3, 1]]]) {
          const { cells } = decodeNotebook(everything);
          const steps = history.map((i) => ({ ...cells[i] }));
          const now = cells.map((cell, i) =>
            i === history[0] ? { ...cell, source: cell.source + "// edited" } : cell);
          const { source } = planNotebook(now, selected < 0 ? undefined : selected, steps, mode, { language, livesOn });
          const args = ["plan", language, selected, mode, livesOn, ...history];
          assert.equal(call(args, everything), source, args.join(" "));
        }
});

test("reads what a program draws like the website", () => {
  const token = "0123abcd";
  const hex = (text) => (text === null ? "-" : Buffer.from(text).toString("hex"));
  const say = (name, ...values) => `\x1b]${token};${[name, ...values].join(";")}\x07`;
  const floats = (type, values) => Buffer.from(new type(values).buffer).toString("base64");
  const program =
    "before\n" +
    say("point", hex("a"), 1, 2.5) + say("point", hex(null), 2, "-inf") + say("point", hex(""), 3, 4) +
    say("chart", hex("Title"), hex(null), hex("")) +
    say("bar", hex("s"), hex("é"), 1) + say("bar", hex("r"), hex("b"), -2) + say("bar", hex("s"), hex("é"), 3) +
    "\x1b]other;" + say("bins", 5) + say("sample", hex("h"), 0.1) + say("bins", 0) + say("bins", 7) +
    say("heatmap", hex("m"), 2, 2, floats(Float64Array, [1 / 3, NaN, 123456789, -2])) +
    say("point", hex("late"), 0, 0) +
    say("picture", hex("p"), 1, 1, 4, "AAAAAA==") + say("sound", hex("s"), 2, 1, 8000, floats(Float32Array, [1, -2])) +
    "after\x1b";
  const charts = chartRecorder();
  charts.point("a", 1, 2.5);
  charts.point("Series", 3, 4);
  charts.start({ title: "Title", x: undefined, y: undefined });
  charts.bar("s", "é", 1);
  charts.bar("r", "b", -2);
  charts.bar("s", "é", 3);
  charts.bins(5);
  charts.sample("h", 0.1);
  charts.bins(0);
  charts.bins(7);
  charts.heatmap("m", [1 / 3, NaN, 123456789, -2], 2);
  charts.point("late", 0, 0);
  const output = { text: "before\n\x1b]other;[4][48]after\x1b", ...charts.take() };
  const cells = [{ kind: "code", source: "", output }];
  assert.equal(call(["output", "c", token], program), serialize({ name: "a.ccnb", cells }));
});

test("reads the messages of GCC and Clang", () => {
  const text = [
    "cell-3.c: In function 'main':",
    "cell-3.c:2:5: error: unknown type name 'x'",
    "src/a.h:10:1: warning: unused: thing [-Wunused]\r",
    "C:\\code\\a.h:4:2: fatal error: gone.h: No such file or directory",
    "execution-2.cpp:1:1: note: here",
    "collect2: error: ld returned 1 exit status",
  ].join("\n");
  const levels = ["error", "warning", "note"];
  const expected = diagnostics(text)
    .problems.filter((p) => p.file)
    .map((p) => [p.line, p.col, levels.indexOf(p.severity), p.message].join("|"));
  const found = call(["problems"], text).trim().split("\n");
  assert.deepEqual(found.map((line) => line.split("|").slice(2).join("|")), expected);
  assert.match(found[0], /^2\|cell-3\.c\|/);
});

test("turns Markdown into safe HTML", () => {
  const html = call(["markdown"], [
    "# A *b* `c<d`", "", "text **bold** my_long_name_x <script>alert(1)</script>", "",
    "- one", "  - inner", "- [x] two", "", "1. first", "2. second", "",
    "| a | b |", "| --- | ---: |", "| 1 | `x` |", "", "```c", "int a = 1 < 2;", "", "# no", "```", "> quote", "",
    "[web](https://a.b/?x=1&y=2 \"t\") [bad](javascript:alert) ![p](x.png) https://c.d/e.",
  ].join("\n"));
  for (const part of [
    "<h1>A <i>b</i> <code>c&lt;d</code></h1>", "<b>bold</b> my_long_name_x &lt;script&gt;",
    "<ul>\n<li>one\n<ul>\n<li>inner\n</li>\n</ul>\n</li>", "\u2611 two", "<ol>\n<li>first\n</li>\n<li>second",
    "<td align=right><b>b</b></td>", "<td align=right><code>x</code></td>", "<pre>int a = 1 &lt; 2;\n\n# no</pre>",
    '<a href="https://a.b/?x=1&amp;y=2">web</a> bad <i>p</i> <a href="https://c.d/e">https://c.d/e</a>.',
  ]) assert.ok(html.includes(part), part + "\n" + html);
  assert.ok(!html.includes("<script"));
});
