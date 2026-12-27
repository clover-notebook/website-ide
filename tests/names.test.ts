import assert from "node:assert/strict";
import { test } from "node:test";
import { matchName, namesIn } from "../src/editor/names.ts";

const list = (source: string, cpp = false) =>
  namesIn(source, cpp).map(({ name, kind, line }) => `${line} ${kind} ${name}`);

test("lists what a C file defines", () => {
  assert.deepEqual(
    list(`#ifndef LIST_H
#define LIST_H
#define MAX(a, b) ((a) > (b) ? (a) : (b))
  # define DEBUG
struct other;
typedef struct node {
  struct inner { int x; } in;
  int value;
} node;
typedef struct { int y; } Point, *PointPtr;
typedef int (*Compare)(const void *, const void *);
typedef struct node Alias;
enum color { RED, GREEN = 3 };
extern int elsewhere;
static const int limits[2] = {1, 2}, *cursor;
int (*callback)(int);
int prototype(int value);
char *copy(const char *text);
static unsigned
long_name(int a) {
  struct local { int z; };
  int inside = 0;
  return inside;
}
typeof(1) modern = 2;
#endif
`),
    [
      "3 macro MAX",
      "4 macro DEBUG",
      "6 type node",
      "7 type inner",
      "10 type Point",
      "10 type PointPtr",
      "11 type Compare",
      "12 type Alias",
      "13 type color",
      "13 variable RED",
      "13 variable GREEN",
      "15 variable limits",
      "15 variable cursor",
      "16 variable callback",
      "20 function long_name",
      "25 variable modern",
    ],
  );
});

test("lists what a C++ file defines, with the names around it", () => {
  assert.deepEqual(
    list(
      `namespace geo {
class Circle {
 public:
  enum class Kind { Small };
  double area() const { return 1; }
  static int count;
  double later();
};
double Circle::later() { return 2; }
template <class T> struct Box { T value; };
using Name = int;
int total = 0;
}
extern "C" { int plain(void) { return 1; } }`,
      true,
    ),
    [
      "2 type geo::Circle",
      "4 type geo::Circle::Kind",
      "4 variable geo::Circle::Kind::Small",
      "5 function geo::Circle::area",
      "9 function geo::Circle::later",
      "10 type geo::Box",
      "11 type geo::Name",
      "12 variable geo::total",
      "14 function plain",
    ],
  );
});

test("puts the names that fit best first", () => {
  assert.equal(matchName("add", "add"), 0);
  assert.equal(matchName("geo::Circle::area", "area()"), 0);
  assert.equal(matchName("geo::Circle::area", "circle::area"), 2);
  assert.equal(matchName("add_item", "add"), 1);
  assert.equal(matchName("list_add", "add"), 2);
  assert.equal(matchName("listAdd", "add"), 2);
  assert.equal(matchName("madden", "add"), 3);
  assert.equal(matchName("remove", "add"), undefined);
  assert.equal(matchName("remove", ""), undefined);
});
