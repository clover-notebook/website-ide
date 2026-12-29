// Notebooks in VS Code, built with the compilers of this computer. Those that
// aren't here are left out, but GitHub has some on each system.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after } from "node:test";
import { copyOwnSources } from "../editors/cells/files.ts";
import { describeCompiler, findCompilers } from "../editors/cells/find.ts";
import { messageReader } from "../editors/cells/messages.ts";
import type { Job } from "../editors/vscode/src/engine.ts";
import { InstalledEngine } from "../editors/vscode/src/installedEngine.ts";
import type { NotebookSettings } from "../editors/vscode/src/settings.ts";
import type { Language } from "../src/language.ts";
import { newDoc, type Doc } from "../src/model.ts";
import { planNotebook, type Step } from "../src/notebook.ts";
import type { Event, Trace } from "../src/runtime/protocol.ts";

const base = mkdtempSync(join(tmpdir(), "clover é test "));
const own = join(base, "own");
copyOwnSources(own);
const root = join(base, "my project");
mkdirSync(root);
writeFileSync(join(root, "twice.h"), "#define TWICE(x) ((x) * 2)\n");
const compilers = await findCompilers();
const engines = compilers.map((compiler) => new InstalledEngine(compiler, own));
after(() => {
  for (const engine of engines) engine.dispose();
  rmSync(base, { recursive: true, force: true });
});

const settings: NotebookSettings = {
  standard: "c17",
  cppStandard: "c++17",
  warnings: "balanced",
  optimization: "0",
  compilerArgs: [],
  linkerArgs: [],
  includePath: [],
  defines: [],
  programArgs: [],
  cwd: "",
  env: {},
  sanitizers: false,
  timeLimit: 0,
};
type Shown = { text: string; events: Event[]; took: number };

/** A notebook whose cells run one after the other, as in Free mode. */
class Session {
  private steps: Step[] = [];
  private traces: Trace[] = [];
  private readonly doc: Doc;
  private readonly engine: InstalledEngine;
  private readonly language: Language;
  answers: string[] = [];
  changes: Partial<NotebookSettings> = {};

  constructor(engine: InstalledEngine, language: Language) {
    this.engine = engine;
    this.language = language;
    this.doc = newDoc(language === "c" ? "a.ccnb" : "a.cppcnb");
    this.doc.cells = [];
  }

  async run(source: string, kind = "code"): Promise<Shown> {
    const cells = this.doc.cells!;
    const index = cells.length;
    cells.push({ id: String(index), kind, source } as (typeof cells)[number]);
    const { language } = this;
    const plan = planNotebook(cells, index, this.steps, "free", { language });
    const project = {
      root: { fsPath: root },
      readOptions: async () => [],
    } as unknown as Job["project"];
    const { signal } = new AbortController();
    const built = await this.engine.build(
      {
        name: this.doc.name,
        language,
        code: plan.source,
        project,
        settings: { ...settings, ...this.changes },
      },
      signal,
    );
    assert.ok(built.program, built.text);
    const events: Event[] = [];
    const start = Date.now();
    await built.program.run({
      count: plan.steps.length,
      previous: this.traces,
      ordered: false,
      livesOn: language === "c++",
      send: (event) => events.push(event),
      controls: () => ({ x: 0, y: 0, keys: [], buttons: 0 }),
      ask: async () => this.answers.shift() ?? null,
      signal,
    });
    const end = events.at(-1)!;
    if (end.type === "exit" && end.traces) {
      this.steps = plan.steps;
      this.traces.push(...end.traces);
    }
    const text = events
      .map((event) => (event.type === "output" ? event.text : ""))
      .join("");
    return { text, events, took: Date.now() - start };
  }
}

const windows = process.platform === "win32";
const pause = windows
  ? "Sleep(1200);\n"
  : "struct timespec pause = {1, 200000000};\nnanosleep(&pause, NULL);\n";
/** Some computers have a Clang that can't use the C++ library beside it. */
const buildsCpp = (path: string) =>
  spawnSync(path, ["-x", "c++", "-fsyntax-only", "-"], {
    input: "#include <iostream>\n",
  }).status === 0;

for (const engine of engines) {
  const { name, kind, c, cpp: found } = engine.compiler;
  const cpp = found && buildsCpp(found);
  // It uses the linker of Visual Studio, which can't replace functions.
  const forgets = windows && kind === "clang";
  const inC = (title: string, body: (session: Session) => Promise<void>) =>
    test(`${name}, C: ${title}`, { skip: !c }, () =>
      body(new Session(engine, "c")),
    );
  const inCpp = (title: string, body: (session: Session) => Promise<void>) =>
    test(`${name}, C++: ${title}`, { skip: !cpp }, () =>
      body(new Session(engine, "c++")),
    );

  inC("cells go on where the last one ended", async (notebook) => {
    await notebook.run('#include "twice.h"\nint total;', "declarations");
    const first = await notebook.run('total = 21;\nprintf("first\\n");');
    assert.equal(first.text, "first\n");
    const second = await notebook.run('printf("%d\\n", TWICE(total));');
    assert.equal(second.text, "42\n");
  });

  inC("input is asked for once, after its question", async (notebook) => {
    notebook.answers = ["7"];
    const first = await notebook.run(
      'int n;\nprintf("Number: ");\nscanf("%d", &n);',
    );
    assert.equal(first.text, "Number: ");
    const second = await notebook.run('printf("%d\\n", n + 1);');
    assert.equal(second.text, "8\n");
  });

  inC("both streams stay with their cell", async (notebook) => {
    await notebook.run('fprintf(stderr, "a\\n");');
    const { events } = await notebook.run(
      'printf("b\\n");\nfprintf(stderr, "c\\n");',
    );
    const output = events.filter((event) => event.type === "output");
    const errors = output.filter(({ stderr }) => stderr);
    assert.equal(errors.map(({ text }) => text).join(""), "c\n");
  });

  inC("the time stays the same and pauses are skipped", async (notebook) => {
    if (forgets) return;
    notebook.changes = { standard: "gnu17" };
    await notebook.run(
      "#include <stdlib.h>\n#include <time.h>" +
        (windows ? "\n#include <windows.h>" : ""),
      "declarations",
    );
    const first = await notebook.run(
      `srand((unsigned)time(NULL));
int number = rand();
long ticks = (long)clock();
${pause}printf("%d %ld", number, ticks);`,
    );
    assert.ok(first.took > 1100, "The first time, it waits.");
    const second = await notebook.run('printf("%d %ld", number, ticks);');
    assert.equal(second.text, first.text);
    assert.ok(second.took < 1000);
  });

  inC("a crash is explained", async (notebook) => {
    const { events } = await notebook.run(
      "int *volatile nowhere = NULL;\n*nowhere = 1;",
    );
    const end = events.at(-1)!;
    assert.equal(end.type, "failed");
    assert.match(end.type === "failed" ? end.message : "", /isn’t its own/);
  });

  inC("charts arrive as data", async (notebook) => {
    await notebook.run('#include "plot.h"', "declarations");
    const { events, text } = await notebook.run(
      'plot("line", 1, 2.5);\nplot("line", 2, 3);\nprintf("done");',
    );
    assert.equal(text, "done");
    const series = events.find((event) => event.type === "series");
    assert.deepEqual(
      series?.type === "series" && series.series.map(({ name }) => name),
      ["line"],
    );
  });

  inC("settings reach the compiler and the program", async (notebook) => {
    notebook.changes = {
      defines: ["SIZE=77"],
      standard: "c11",
      env: { GREETING: "hey" },
    };
    await notebook.run("#include <stdlib.h>", "declarations");
    const { text } = await notebook.run(
      'printf("%d %ld %s", SIZE, __STDC_VERSION__, getenv("GREETING"));',
    );
    assert.equal(text, "77 201112 hey");
  });

  inCpp("objects live on", async (notebook) => {
    await notebook.run("#include <vector>", "declarations");
    await notebook.run("std::vector<int> list{1, 2};\nlist.push_back(3);");
    const { text } = await notebook.run("std::cout << list.size();");
    assert.equal(text, "3");
  });

  // The library of Apple keeps these to itself.
  if (process.platform !== "darwin" && !forgets)
    inCpp("clocks and random numbers stay the same", async (notebook) => {
      await notebook.run(
        "#include <chrono>\n#include <random>",
        "declarations",
      );
      const first = await notebook.run(
        `std::random_device device;
auto number = device();
auto now = std::chrono::system_clock::now().time_since_epoch().count();
auto steady = std::chrono::steady_clock::now().time_since_epoch().count();
std::cout << number << ' ' << now << ' ' << steady;`,
      );
      const second = await notebook.run(
        "std::cout << number << ' ' << now << ' ' << steady;",
      );
      assert.equal(second.text, first.text);
    });
}

test("compilers are known by what they say", () => {
  const name = (text: string) => describeCompiler(text)?.name;
  assert.equal(
    name("gcc (Ubuntu 13.3.0-6ubuntu2~24.04) 13.3.0\nCopyright (C) 2023"),
    "GCC 13.3.0",
  );
  assert.equal(
    name("Apple clang version 17.0.0 (clang-1700.0.13.3)\nTarget: arm64"),
    "Apple Clang 17.0.0",
  );
  assert.equal(name("Ubuntu clang version 18.1.3 (1ubuntu1)"), "Clang 18.1.3");
  assert.equal(name("something else"), undefined);
});

test("a message that arrives in pieces is no output", () => {
  const all = "one\x1b]key;cell;1\x07two\x1b]other\x07";
  for (let size = 1; size < all.length; size++) {
    let text = "";
    const names: string[] = [];
    const reader = messageReader(
      "key",
      (part) => (text += part),
      ({ name, values }) => names.push(name + values),
    );
    for (let at = 0; at < all.length; at += size)
      reader.read(all.slice(at, at + size));
    reader.end();
    assert.equal(text, "onetwo\x1b]other\x07");
    assert.deepEqual(names, ["cell1"]);
  }
});
