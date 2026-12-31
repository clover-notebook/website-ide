import { test } from "node:test";
import assert from "node:assert/strict";
import {
  askingSource,
  findNumbers,
  stepOf,
  turned,
  withoutCalls,
  withValues,
  write,
} from "../src/knobs/numbers.ts";

const source = `#include <stdio.h>
#define G 9.81 // gravity
#define N 8
enum { A = 3 };
double top = 4.5;
int main(void) {
  int a[N], b[4] = {1, 2};
  static int q = 5;
  float f = .5f;
  unsigned long u = 10'000UL;
  switch (a[0]) { case 3: a[1] = 7; break; }
  for (int i = 0; i < 1000; i++) printf("%d 12", i * 0x10 + 010); /* 99 */
  return 1e-3 > 2. ;
}
`;
const listed = (language: "c" | "c++") =>
  findNumbers(source, language)
    .map((n) => `${n.line}:${n.digits}${n.ending}${n.live ? "*" : ""}`)
    .join(" ");

test("finds every number, and which ones a program can ask for", () => {
  const expected =
    "2:9.81* 3:8 4:3 5:4.5 7:4 7:1* 7:2* 8:5 9:.5f* 10:10'000UL* " +
    "11:0* 11:3 11:1* 11:7* 12:0* 12:1000* 13:1e-3* 13:2.*";
  assert.equal(listed("c"), expected);
  assert.equal(listed("c++"), expected);
});

test("a value that did not change leaves the source as it was", () => {
  const numbers = findNumbers(source, "c");
  const values = numbers.map(({ value }) => value);
  assert.equal(withValues(source, numbers, values), source);
  values[0] = 1.6;
  values[15] = 1100;
  assert.equal(
    withValues(source, numbers, values),
    source.replace("9.81", "1.6").replace("1000;", "1100;"),
  );
});

test("numbers keep their type when they are written", () => {
  const one = (text: string) => findNumbers(`int main(){f(${text});}`, "c")[0];
  assert.equal(write(one("2.50"), 3), "3.0");
  assert.equal(write(one("0.5f"), 0.75), "0.75f");
  assert.equal(write(one("7u"), 12), "12u");
  assert.equal(write(one("1e-3"), 0.002), "2.0e-3");
  assert.equal(write(one("0.001"), 0.0012), "0.0012");
});

test("steps fit the size of a number and never pass zero", () => {
  const one = (text: string) => findNumbers(`int main(){f(${text});}`, "c")[0];
  assert.equal(stepOf(one("3")), 1);
  assert.equal(stepOf(one("5000")), 100);
  assert.equal(turned(one("0.5"), 0.5, 3), 0.53);
  // "a-3" must not become "a--1".
  assert.equal(turned(one("3"), 3, -9), 0);
});

test("a program asks for live numbers and has the others in its text", () => {
  const code = "int a[4];\nint main(){return 7;}";
  const numbers = findNumbers(code, "c");
  const asking = askingSource(code, numbers, [5, 7], "m.c", "c");
  assert.match(asking, /#line 1 "m.c"\nint a\[5\];\n/);
  assert.match(asking, /return \(\(int\)__clover_knob\(1\)\);/);
});

test("numbers at a line that does not build are no longer asked for", () => {
  const code = "#define N 3\nint main(){\nint a = 1;\nint b = N;}";
  const numbers = findNumbers(code, "c");
  assert.deepEqual(
    withoutCalls(code, numbers, [4])?.map(({ live }) => live),
    [false, true],
  );
  assert.deepEqual(
    withoutCalls(code, numbers, [3])?.map(({ live }) => live),
    [true, false],
  );
  assert.equal(withoutCalls(code, numbers, [2]), undefined);
});
