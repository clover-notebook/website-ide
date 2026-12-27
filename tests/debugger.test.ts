import assert from "node:assert/strict";
import { after, before, test } from "node:test";
// @ts-expect-error The package has no types for this part.
import { createToolchain } from "@live-codes/clang-wasm/toolchain";
import {
  debugCompile,
  debuggerObject,
  debugLink,
} from "../src/runtime/debugger/debugBuild.ts";
import type {
  Breakpoint,
  DebugCommand,
  Go,
  Row,
  Stopped,
} from "../src/runtime/debugger/protocol.ts";
import { execute } from "../src/runtime/execute.ts";
import { compileObject } from "../scripts/run-objects.mjs";

// Runs C programs in the debugger, as the compiler worker builds them. The
// browser tests do the same with C++.
let toolchain: Awaited<ReturnType<typeof createToolchain>>;
before(async () => {
  const object = await compileObject("debugger");
  toolchain = await createToolchain();
  const { runtime } = toolchain;
  const run = runtime.run.bind(runtime);
  runtime.run = (module: unknown, out: unknown, ...args: string[]) =>
    args[0] === "wasm-ld"
      ? run(module, out, ...args, debuggerObject, ...debugLink)
      : run(module, out, ...args);
  await runtime.ready;
  runtime.memfs.addFile(debuggerObject, object);
});
after(() => toolchain.dispose());

type Plan = {
  breakpoints?: (number | Omit<Breakpoint, "file">)[];
  watches?: string[];
  opened?: string[];
  // What to do at each stop. After these, the program goes on.
  then?: (Go | DebugCommand)[];
};
async function debug(code: string, plan: Plan = {}) {
  const { raw, error, result } = await toolchain.captureCompilerOutput(() =>
    toolchain.runtime.compileArtifact(code, {
      language: "C",
      fileName: "main.c",
      maxWasmMemoryBytes: 128 << 20,
      workspaceFiles: [],
      compileArgs: ["-fgnuc-version=4.2.1", "-std=c17", "-w", ...debugCompile],
    }),
  );
  if (error) throw Error(raw);
  const stops: Stopped[] = [];
  const then = [...(plan.then ?? [])];
  let output = "";
  let failure = "";
  await execute(
    {
      fileName: "main.c",
      bytes: new Uint8Array(result.bytes),
      args: [],
      files: [],
      bridge: "",
      debug: {
        breakpoints: (plan.breakpoints ?? []).map((mark) => ({
          file: "main.c",
          ...(typeof mark === "number" ? { line: mark } : mark),
        })),
        look: {
          frame: 0,
          opened: plan.opened ?? [],
          watches: plan.watches ?? [],
        },
      },
    },
    {
      async: false,
      exchange(event) {
        if (event.type !== "stopped") return { input: null };
        stops.push(event.stopped);
        const next = then.shift() ?? "on";
        return { debug: typeof next === "string" ? { go: next } : next };
      },
      send(event) {
        if (event.type === "output") output += event.text;
      },
    },
  ).catch((error: Error) => (failure = error.message));
  return { stops, output, failure };
}
/** Where it stopped, as "function:line", from the inside to the outside. */
const place = ({ threads, thread }: Stopped) =>
  threads
    .find(({ id }) => id === thread)!
    .frames.map(({ name, line }) => `${name}:${line}`)
    .join(" ");
const values = (rows: Row[]): Record<string, string> =>
  Object.fromEntries(
    rows.map(({ name, value, problem }) => [name, problem ?? value]),
  );

const loops = `#include <stdio.h>
static int twice(int x) {
  return 2 * x;
}
int main(void) {
  int n = 0;
  for (int i = 0; i < 3; i++) n += i;
  while (n < 5) n++;
  do {
    n = twice(n);
  } while (n < 15);
  while (1) {
    n++;
    if (n > 21) break;
  }
  printf("%d\\n", n);
}
`;

test("without a breakpoint it stops at the first line, and steps line by line", async () => {
  const { stops, output } = await debug(loops, {
    then: Array(40).fill("into"),
  });
  assert.deepEqual(stops.map(place), [
    ...["main:6", "main:7", "main:8"],
    ...["main:10", "twice:3 main:10", "main:11"],
    ...["main:10", "twice:3 main:10", "main:11"],
    ...["main:13", "main:14", "main:12", "main:13", "main:14"],
    ...["main:16", "main:17"],
  ]);
  assert.equal(stops[0].reason, "start");
  assert.equal(stops[1].reason, "step");
  assert.equal(output, "22\n");
});

test("a breakpoint inside a loop stops each time, and steps over and out", async () => {
  const each = await debug(loops, { breakpoints: [13] });
  assert.deepEqual(each.stops.map(place), ["main:13", "main:13"]);
  assert.deepEqual(
    each.stops.map(({ variables }) => values(variables)),
    [{ n: "20" }, { n: "21" }],
  );
  const steps = await debug(loops, {
    breakpoints: [10],
    then: ["over", "over", "into", "out"],
  });
  assert.deepEqual(steps.stops.map(place), [
    "main:10",
    "main:11",
    "main:10",
    "twice:3 main:10",
    "main:11",
  ]);
});

test("a breakpoint on a line that does nothing moves to the next one", async () => {
  const { stops } = await debug(loops, { breakpoints: [15] });
  assert.deepEqual(stops.map(place), ["main:16"]);
});

test("conditions choose when a breakpoint stops, and mistakes in them show", async () => {
  const only = await debug(loops, {
    breakpoints: [{ line: 13, condition: "n % 2 == 1" }],
  });
  assert.deepEqual(
    only.stops.map(({ variables }) => values(variables)),
    [{ n: "21" }],
  );
  const wrong = await debug(loops, {
    breakpoints: [{ line: 13, condition: "n = 2" }],
  });
  assert.equal(
    wrong.stops[0].message,
    "This would change a value. Compare with ==",
  );
});

test("breakpoints can change while the program is stopped", async () => {
  const { stops } = await debug(loops, {
    breakpoints: [6],
    then: [{ breakpoints: [{ file: "main.c", line: 16 }] }],
  });
  assert.deepEqual(stops.map(place), ["main:6", "main:6", "main:16"]);
});

const types = `#include <stdio.h>
#include <stdlib.h>
#include <stdbool.h>
enum color { RED, GREEN = 5 };
union word { int whole; unsigned char bytes[4]; };
struct node { int value; struct node *next; char name[8]; unsigned low : 3, high : 5; };
int total = 7, unused = 8;
static int run(int (*f)(int), int x) { return f(x); }
static int half(int x) { return x / 2; }
int main(void) {
  struct node second = {2, NULL, "two", 1, 9}, first = {1, &second, "one", 5, 30};
  struct node *list = &first, *none = NULL;
  enum color c = GREEN;
  union word w = {258};
  double d[3] = {1.5, -2, 3};
  int grid[2][2] = {{1, 2}, {3, 4}}, many[250] = {0};
  char *text = "a \\"b\\"\\n", letter = 'x';
  bool yes = true;
  unsigned long long big = 18446744073709551615u;
  float f = 0.1f;
  int (*call)(int) = half;
  many[249] = run(call, total);
  return 0;
}
`;

test("shows values of every kind of type", async () => {
  const { stops } = await debug(types, {
    breakpoints: [23],
    opened: ["local/list", "local/list/1 next", "local/w", "local/many"],
    watches: [
      "list->next->value + total",
      "d[1] * 2",
      "grid[1][0]",
      "sizeof(struct node)",
      "*none",
      "list->nothing",
      "half(2)",
      "c == GREEN && yes",
      "(char)(letter + 1)",
      "big",
      "&list->next->name[1]",
    ],
  });
  const [{ variables, globals, watches }] = stops;
  const shown = values(variables);
  assert.equal(shown.c, "GREEN (5)");
  assert.equal(shown.d, "{1.5, -2, 3}");
  assert.equal(shown.grid, "{{1, 2}, {3, 4}}");
  assert.match(shown.text, /"a \\"b\\"\\n"$/);
  assert.equal(shown.letter, "120 'x'");
  assert.equal(shown.yes, "true");
  assert.equal(shown.big, "18446744073709551615");
  assert.equal(shown.f, "0.1");
  assert.match(shown.none, /NULL/);
  assert.match(shown.call, /half/);
  const inside = (rows: Row[], name: string) =>
    rows.find((row) => row.name === name)!.rows!;
  const list = inside(variables, "list");
  const { next, ...rest } = values(list);
  assert.deepEqual(rest, { value: "1", name: '"one"', low: "5", high: "30" });
  assert.match(next, /^0x/);
  assert.equal(values(inside(list, "next")).name, '"two"');
  assert.equal(values(inside(variables, "w")).whole, "258");
  // Long arrays open in parts.
  assert.equal(inside(variables, "many").length, 3);
  assert.deepEqual(values(globals), { total: "7" });
  const watched = values(watches);
  assert.equal(watched["list->next->value + total"], "9");
  assert.equal(watched["d[1] * 2"], "-4");
  assert.equal(watched["grid[1][0]"], "3");
  assert.equal(watched["sizeof(struct node)"], "20");
  assert.equal(watched["list->nothing"], "It has no part with this name");
  assert.equal(watched["half(2)"], "Watches can't call functions");
  assert.equal(watched["c == GREEN && yes"], "true");
  assert.equal(watched["(char)(letter + 1)"], "121 'y'");
});

test("only shows variables that exist at the line", async () => {
  const { stops } = await debug(
    `int main(void) {
  int a = 1;
  {
    int b = 2;
    a += b;
  }
  int a2 = a;
  return a2 - 3;
}
`,
    { then: Array(9).fill("over") },
  );
  assert.deepEqual(
    stops.map(
      (stop) => place(stop) + " " + Object.keys(values(stop.variables)),
    ),
    ["main:2 ", "main:4 a", "main:5 b,a", "main:7 a", "main:8 a,a2"],
  );
});

test("shows where a program crashed, and an endless recursion", async () => {
  const crash = await debug(
    `int divide(int a, int b) {
  return a / b;
}
int main(void) {
  int zero = 0;
  return divide(1, zero);
}
`,
    { breakpoints: [100] },
  );
  assert.equal(crash.stops.at(-1)?.reason, "crash");
  assert.equal(place(crash.stops.at(-1)!), "divide:2 main:6");
  assert.deepEqual(values(crash.stops.at(-1)!.variables), { a: "1", b: "0" });
  assert.notEqual(crash.failure, "");
  const endless = await debug(
    `int deeper(int n) {
  return deeper(n + 1) + 1;
}
int main(void) {
  return deeper(0);
}
`,
    { breakpoints: [100] },
  );
  const [{ frames, hidden }] = endless.stops.at(-1)!.threads;
  assert.equal(frames.length, 200);
  assert.ok(hidden > 100);
});
