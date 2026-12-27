import assert from "node:assert/strict";
import test from "node:test";
import {
  commentOf,
  declarationsIn,
  readComment,
} from "../src/editor/declarations.ts";

const describe = (source: string, cpp = false) =>
  declarationsIn(source, cpp).map(
    (d) =>
      `${d.kind} ${d.owner ? d.owner + "." : ""}${d.name}: ${source
        .slice(d.from, d.shown)
        .replace(/\s+/g, " ")
        .trim()}${d.number === undefined ? "" : " #" + d.number}`,
  );

test("lists every declaration of a C file, also inside of functions", () => {
  const source = `#define MAX(a, b) \\
  ((a) > (b) ? (a) : (b)) // the larger
struct list { int size, *data; int (*compare)(int a); };
typedef struct { double x; } Point;
enum color { RED = 0x10, GREEN, BLUE = RED, NONE, LAST = -2, END };
extern int total;
int add(struct list *list, int value);
static int main_loop(void) {
  for (int i = 0; i < 3; i++) { char name[4] = "x"; }
  return 0;
}
`;
  assert.deepEqual(describe(source), [
    "type list: struct list { int size, *data; int (*compare)(int a); }",
    "field list.size: int size, *data;",
    "field list.data: int size, *data;",
    "field list.compare: int (*compare)(int a);",
    "variable a: int a",
    "type Point: typedef struct { double x; } Point;",
    "field x: double x;",
    "type color: enum color { RED = 0x10, GREEN, BLUE = RED, NONE, LAST = -2, END }",
    "constant color.RED: RED = 0x10 #16",
    "constant color.GREEN: GREEN #17",
    "constant color.BLUE: BLUE = RED",
    "constant color.NONE: NONE",
    "constant color.LAST: LAST = -2 #-2",
    "constant color.END: END #-1",
    "variable total: extern int total;",
    "function add: int add(struct list *list, int value);",
    "variable list: struct list *list",
    "variable value: int value",
    "function main_loop: static int main_loop(void)",
    "variable i: int i = 0;",
    'variable name: char name[4] = "x";',
    "macro MAX: #define MAX(a, b) \\ ((a) > (b) ? (a) : (b))",
  ]);
  const i = declarationsIn(source, false).find((d) => d.name === "i")!;
  assert.match(source.slice(i.scope!.from, i.scope!.to), /^for \(.*\}$/s);
});

test("lists what C++ adds", () => {
  const source = `namespace geo {
template <class T> T largest(T a, T b);
class Circle : Shape {
public:
  Circle(double r) : r(r) {}
  double area() const { return r; }
private:
  double r = 1;
};
double Circle::twice() { return 2 * r; }
using Row = std::vector<int>;
void all() {
  auto [key, value] = pair;
  for (const auto &item : items) use(item);
}
}
`;
  assert.deepEqual(
    describe(source, true).filter((line) => !/^variable (a|b):/.test(line)),
    [
      "function largest: template <class T> T largest(T a, T b);",
      "type Circle: class Circle : Shape { public: Circle(double r) : r(r) {} double area() const { return r; } private: double r = 1; }",
      "function Circle.Circle: Circle(double r)",
      "variable r: double r",
      "function Circle.area: double area() const",
      "field Circle.r: double r = 1;",
      "function twice: double Circle::twice()",
      "type Row: using Row = std::vector<int>;",
      "function all: void all()",
      "variable key: auto [key, value] = pair;",
      "variable value: auto [key, value] = pair;",
      "variable item: for (const auto &item : items) use(item);",
    ],
  );
});

test("finds the comment of a declaration", () => {
  const source = `/* License */

/** Adds a value.
 *  Doubles the space when it is full.
 */
void add(int value);
// One
// two
int both; /* not this */
int width; // in pixels
struct point {
  int x; ///< from the left
  int y; /* from the top */
};
int bare;

// About the next section

int far;
enum { ON, // it runs
  OFF };
`;
  const comment = (name: string) =>
    commentOf(
      source,
      declarationsIn(source, false).find((d) => d.name === name)!,
    );
  assert.equal(
    comment("add"),
    "Adds a value. Doubles the space when it is full.",
  );
  assert.equal(comment("both"), "One two");
  assert.equal(comment("width"), "in pixels");
  assert.equal(comment("x"), "from the left");
  assert.equal(comment("y"), "from the top");
  assert.equal(comment("bare"), "");
  assert.equal(comment("far"), "");
  assert.equal(comment("ON"), "it runs");
  assert.equal(comment("OFF"), "");
});

test("reads the commands of Doxygen", () => {
  assert.equal(
    readComment(`/**
 * @brief Copies a text.
 *
 * It ends with a zero.
 * @param[in] from  what to copy
 * @param size - how much of it,
 *   at most
 * @return the copy
 * \\note Free it.
 */`),
    "Copies a text.\nIt ends with a zero.\n• from: what to copy\n• size: how much of it, at most\n→ the copy\nNote: Free it.",
  );
});
