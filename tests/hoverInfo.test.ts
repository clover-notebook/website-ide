import assert from "node:assert/strict";
import test from "node:test";
import {
  declare,
  hoverInfo,
  placeToAsk,
  readAnswer,
} from "../src/editor/hoverInfo.ts";
import { newDoc } from "../src/model.ts";

// "|" marks the place, in the first file that has it.
function at(sources: Record<string, string>, answer = "") {
  let place: { name: string; offset: number } | undefined;
  const files = Object.entries(sources).map(([name, text]) => {
    const offset = text.indexOf("|");
    if (offset < 0) return newDoc(name, text);
    place = { name, offset };
    return newDoc(name, text.slice(0, offset) + text.slice(offset + 1));
  });
  const file = files.find((f) => f.name === place!.name)!;
  return hoverInfo({
    file,
    files,
    id: file.id,
    source: file.source,
    offset: place!.offset,
    answer,
  });
}

test("writes a type and a name as a declaration", () => {
  assert.equal(declare("int", "a"), "int a");
  assert.equal(declare("const char *", "a"), "const char *a");
  assert.equal(declare("int[3][4]", "a"), "int a[3][4]");
  assert.equal(declare("char *[4]", "a"), "char *a[4]");
  assert.equal(declare("int (*)(int)", "a"), "int (*a)(int)");
  assert.equal(declare("std::vector<int>", "a"), "std::vector<int> a");
});

test("reads what Clang says about a name", () => {
  assert.deepEqual(
    readAnswer(
      `COMPLETION: addition : [#int#]addition
COMPLETION: add : [#int#]add(<#List *l#>, <#int value#>{#, <#int more#>#})[# const#] : Adds : one.
COMPLETION: add : add : A type.
`,
      "add",
    ),
    [
      {
        type: "int",
        shown: "add(List *l, int value, int more) const",
        comment: "Adds : one.",
      },
      { type: "", shown: "add", comment: "A type." },
    ],
  );
});

test("shows the declaration and its comment from another file", () => {
  const files = {
    "main.c": '#include "list.h"\nint main(void) { return ad|d(1); }\n',
    "list.h": "/** Adds a value. */\nint add(int value);\n",
    "list.c": '#include "list.h"\nint add(int v) { return v; }\n',
  };
  assert.deepEqual(at(files), {
    code: ["int add(int value);"],
    more: 0,
    comment: "Adds a value.",
    file: "list.h",
  });
  // The comment can be at the function itself, which this file does not see.
  const elsewhere = {
    ...files,
    "list.h": "int add(int value);\n",
    "list.c": "// From the source\nint add(int v) { return v; }\n",
  };
  assert.equal(at(elsewhere)!.comment, "From the source");
});

test("the innermost name counts, and fields only after a dot", () => {
  const source = (use: string) => `int size; // global
struct list { char *size; }; // no
int main(void) {
  struct list l;
  ${use}
  long size = 3; // local
  { short size; size++; }
}
`;
  assert.equal(at({ "a.c": source("si|ze;") })!.comment, "global");
  assert.equal(
    at({ "a.c": source("l.si|ze;") })!.code[0].startsWith("char *size;"),
    true,
  );
  const local = source("").replace("long size = 3; // local", "$& si|ze;");
  assert.equal(
    at({ "a.c": local.replace("// local", "") })!.code[0],
    "long size = 3;",
  );
});

test("tells apart fields of one name with what Clang says", () => {
  const source =
    "struct a { int x; }; // A\nstruct b {\n  double x; // of b\n};\nvoid f(struct b *p) { p->|x; }\n";
  assert.equal(at({ "a.c": source }), undefined);
  const answer = "COMPLETION: x : [#double#]x";
  assert.deepEqual(at({ "a.c": source }, answer), {
    code: ["double x;  // in b"],
    more: 0,
    comment: "of b",
    file: undefined,
  });
});

test("says what the code leaves out", () => {
  assert.equal(
    at({ "a.c": "enum color { RED = 4, GREEN };\nint a = GR|EEN;\n" })!.code[0],
    "enum color { GREEN = 5 }",
  );
  assert.equal(
    at(
      { "a.cpp": "void f() { auto it = m.begin(); i|t; }" },
      "COMPLETION: it : [#std::vector<int>::iterator#]it",
    )!.code[0],
    "std::vector<int>::iterator it",
  );
  assert.equal(
    at({ "a.c": "int a, *b, c;\nint d = *|b;" }, "COMPLETION: b : [#int *#]b")!
      .code[0],
    "int *b",
  );
});

test("shows functions of a library, and nothing where nothing is known", () => {
  assert.deepEqual(
    at(
      { "a.c": 'int n = str|len("a");' },
      "COMPLETION: strlen : [#__size_t#]strlen(<#const char *#>)",
    ),
    { code: ["size_t strlen(const char *)"], more: 0, comment: "" },
  );
  assert.equal(at({ "a.c": 'int n = str|len("a");' }), undefined);
  assert.equal(at({ "a.c": "re|turn 0;" }), undefined);
  assert.equal(at({ "a.c": "// not a na|me\nint name; " }), undefined);
  const many = Array.from(
    { length: 7 },
    (_, i) => `COMPLETION: sort : [#void#]sort(<#T${i} a#>)`,
  ).join("\n");
  const info = at({ "a.cpp": "void f() { std::so|rt(); }" }, many)!;
  assert.equal(info.code.length, 4);
  assert.equal(info.more, 3);
});

test("picks the function of C++ whose parameters fit", () => {
  const source =
    "// one\nint area(int side);\n// two\nint area(int w, int h = 2);\nint a = ar|ea(3);\n";
  const one = "COMPLETION: area : [#int#]area(<#int side#>)";
  const two = "COMPLETION: area : [#int#]area(<#int w#>{#, <#int h#>#})";
  assert.equal(at({ "a.cpp": source }, one)!.comment, "one");
  assert.equal(at({ "a.cpp": source }, two)!.comment, "two");
  assert.equal(at({ "a.cpp": source }, one + "\n" + two)!.code.length, 2);
});

test("shortens a long structure", () => {
  const fields = Array.from({ length: 40 }, (_, i) => `  int f${i};\n`).join(
    "",
  );
  const { code } = at({
    "a.c": `struct big {\n${fields}};\nstruct b|ig x;\n`,
  })!;
  assert.equal(code[0].split("\n").length, 14);
  assert.match(code[0], /^struct big \{[^]*…\n\}/);
});

test("asks about a variable where it is known", () => {
  const source = "void f(int n) { auto a = g(n); for (auto &x : a) { x++; } }";
  const place = (at: number) => source.slice(placeToAsk(source, at, true));
  assert.match(place(source.indexOf("a =")), /^ for/);
  assert.match(place(source.indexOf("x :")), /^ x\+\+/);
  assert.match(place(source.indexOf("g(")), /^g\(n\);/);
});
