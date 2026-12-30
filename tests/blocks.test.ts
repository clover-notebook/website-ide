import assert from "node:assert/strict";
import test from "node:test";
import {
  blocksIn,
  depthOf,
  linesToKeep,
  type Block,
} from "../src/editor/blocks.ts";

const pairs = (source: string) =>
  blocksIn(source).map(({ first, last }) => [first, last]);

test("finds functions, classes, loops and conditions", () => {
  assert.deepEqual(
    pairs(`namespace a
{
#define X
// f {
static int
f(int a,
  int b) /* { */
{
    for (;;) {
        g({1,
           2}, "}", '{', 1'000, R"(})");
        h();
    }
}
}
`),
    [
      [1, 15],
      [6, 14],
      [9, 13],
      [10, 11],
    ],
  );
  assert.deepEqual(
    pairs(`if (a) {
  b();
} else if (c) {
  d();
} else {
  do {
    e();
  } while (f);
}`),
    [
      [1, 3],
      [3, 5],
      [5, 9],
      [6, 8],
    ],
  );
});

test("shows the line with the name", () => {
  assert.deepEqual(
    pairs(`class List : public Base {
public:
    void add(int value) {
        grow();
    }
    template <typename T, int size = 3>
    T *
    find(T value)
    {
        switch (value) {
        case 1:
            while (true) {
                stop();
            }
        }
    }
};`),
    [
      [1, 17],
      [3, 5],
      [8, 16],
      [10, 15],
      [12, 14],
    ],
  );
  assert.deepEqual(pairs("template <class T>\nstruct A {\n  T a;\n};"), [
    [2, 4],
  ]);
  assert.deepEqual(pairs("int a[] = {\n  1,\n};\nint b[] = {1};"), [[1, 3]]);
});

test("understands code that isn't finished", () => {
  assert.deepEqual(
    pairs("void f() {\n  g(1;\n  if (x {\n  }\n}\nvoid h() {\n"),
    [
      [1, 5],
      [3, 4],
    ],
  );
  assert.deepEqual(pairs('}\n{ "\n}\n/* {'), [[2, 3]]);
  for (const source of ["", "{", "}", "'", '"\\', 'R"(', "/", "/*"])
    assert.deepEqual(pairs(source), []);
});

test("stays quick with a long file", () => {
  const part = 'int f(int a) {\n  for (;;) {\n    g(a, "b");\n  }\n}\n';
  const start = performance.now();
  assert.equal(blocksIn(part.repeat(20_000)).length, 40_000);
  assert.ok(performance.now() - start < 2000);
});

// Every line is 10 high, and `scrolled` of the code is above what is seen.
const keep = (blocks: Block[], scrolled: number, most = 5) =>
  linesToKeep(
    blocks,
    {
      height: 10,
      at: (y) => Math.floor((y + scrolled) / 10) + 1,
      top: (line) => (line - 1) * 10 - scrolled,
      bottom: (line) => line * 10 - scrolled,
    },
    most,
  ).map(({ line, top }) => [line, top]);

test("keeps the first lines of the blocks around the code", () => {
  const blocks = [
    { first: 1, last: 50 },
    { first: 3, last: 20 },
    { first: 6, last: 10 },
    { first: 20, last: 40 },
    { first: 52, last: 60 },
  ];
  assert.deepEqual(keep(blocks, 0), []);
  // It takes the place where the line was about to leave.
  assert.deepEqual(keep(blocks, 1), [[1, 0]]);
  assert.deepEqual(keep(blocks, 10), [[1, 0]]);
  assert.deepEqual(keep(blocks, 12), [
    [1, 0],
    [3, 10],
  ]);
  assert.deepEqual(keep(blocks, 60), [
    [1, 0],
    [3, 10],
    [6, 20],
  ]);
  assert.deepEqual(keep(blocks, 60, 2), [
    [1, 0],
    [3, 10],
  ]);
  // The last line of the innermost block pushes it out.
  assert.deepEqual(keep(blocks, 74), [
    [1, 0],
    [3, 10],
    [6, 16],
  ]);
  assert.deepEqual(keep(blocks, 80), [
    [1, 0],
    [3, 10],
  ]);
  // "} else {" takes the place of what came before.
  assert.deepEqual(keep(blocks, 180), [
    [1, 0],
    [3, 10],
  ]);
  assert.deepEqual(keep(blocks, 181), [
    [1, 0],
    [20, 10],
  ]);
  assert.deepEqual(keep(blocks, 493), [[1, -3]]);
  assert.deepEqual(keep(blocks, 505), []);
  assert.deepEqual(keep(blocks, 511), [[52, 0]]);
});

test("knows how deep a line is", () => {
  const blocks = [
    { first: 1, last: 9 },
    { first: 3, last: 5 },
  ];
  assert.deepEqual(
    [1, 2, 3, 4, 5, 6, 10].map((line) => depthOf(blocks, line)),
    [0, 1, 1, 2, 2, 1, 0],
  );
});
