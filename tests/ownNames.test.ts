import { test } from "node:test";
import assert from "node:assert/strict";
import { newDoc } from "../src/model.ts";
import { ownNames, startsWord, withoutWord } from "../src/editor/ownNames.ts";

function names(name: string, source: string, headers: Record<string, string>) {
  const file = newDoc(name, source);
  const files = Object.entries(headers).map(([path, text]) =>
    newDoc(path, text),
  );
  return ownNames(file, [file, ...files], file.id, source);
}

test("own names are those that the program declares, not those it uses", () => {
  const found = names(
    "main.c",
    `#include <stdio.h>
#include "words.h"
#define TOTAL 3
typedef struct hey { int inside; } t_hey;
enum color { TEAL };
static int twice(int number) { return number * 2; }
int main(void) { t_hey test; printf("%d", twice(TOTAL)); strlen("a"); }`,
    { "words.h": "int count_words(const char *text);", "other.h": "int far;" },
  );
  for (const name of "TOTAL hey t_hey TEAL twice number test count_words".split(
    " ",
  ))
    assert.ok(found.has(name), name);
  for (const name of ["printf", "strlen", "inside", "far", "int"])
    assert.ok(!found.has(name), name);
});

test("in C++, members and namespaces' contents count, and names of std don't", () => {
  const found = names(
    "main.cpp",
    `#include <vector>
using namespace std;
namespace geo { class Shape { int sides; void turn() {} }; }
int main() { vector<int> values; for (auto &item : values) printf("%d", item); }`,
    {},
  );
  for (const name of ["Shape", "sides", "turn", "values", "item"])
    assert.ok(found.has(name), name);
  for (const name of ["vector", "printf", "std"])
    assert.ok(!found.has(name), name);
});

test("a half-written word doesn't make a declaration of the next line", () => {
  const source = 'int main(void) {\n  pri\n  printf("Hi");\n}';
  const written = withoutWord(source, source.indexOf("pri"));
  assert.equal(written.length, source.length);
  assert.ok(!names("main.c", written, {}).has("printf"));
  assert.ok(!names("main.cpp", written, {}).has("printf"));
});

test("a name fits when one of its words begins with what was typed", () => {
  for (const [name, typed] of [
    ["test", "T"],
    ["t_hey", "he"],
    ["listCount", "co"],
    ["HTTPServer", "ser"],
    ["my_list_add", "list_a"],
    ["anything", ""],
  ])
    assert.ok(startsWord(name, typed), name);
  for (const [name, typed] of [
    ["my_xprintf", "printf"],
    ["blueprint", "print"],
    ["HTTPServer", "ttp"],
  ])
    assert.ok(!startsWord(name, typed), name);
});
