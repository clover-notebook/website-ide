import assert from "node:assert/strict";
import test from "node:test";
import type { Doc, Workspace } from "../src/model.ts";
import { parseLine, ShellSyntaxError } from "../src/shell/parse.ts";
import { Shell } from "../src/shell/shell.ts";
import { say } from "../src/shell/tools.ts";

const doc = (name: string, source = ""): Doc => ({ id: name, name, source });

// Stands in for the compiler and the browser: a program is a function here.
type Program = (args: string[], input: string) => string;
function open(
  files: Record<string, string | Program>,
  typed: (string | null)[] = [],
) {
  let workspace = {
    files: Object.entries(files).map(([name, what]) =>
      doc(name, typeof what === "string" ? what : name),
    ),
    tabs: [],
    active: "",
    name: "Test",
  } as Workspace;
  let screen = "";
  let builds = 0;
  const shell = new Shell({
    workspace: () => workspace,
    print: (text) => (screen += text),
    show() {},
    ask: async () => typed.shift() ?? null,
    async build(file) {
      builds++;
      return file.source === "broken"
        ? { text: "a mistake" }
        : { text: "", bytes: new Uint8Array() };
    },
    start(_, file, __, args, input, host) {
      let stopped = false;
      queueMicrotask(async () => {
        const program = files[file.name] as Program;
        let text = input && new TextDecoder().decode(input);
        if (text === undefined && program.length > 1)
          text =
            ((await host.answer!({ type: "input" })) as { input: string })
              .input ?? "";
        if (stopped) return;
        host.hear({
          type: "output",
          text: program(args, text ?? ""),
          stderr: false,
        });
        host.hear({
          type: "exit",
          code: args[0] === "fail" ? 3 : 0,
          files: [],
        });
      });
      return () => (stopped = true);
    },
    draw: async () => ({}),
    clear: () => (screen = ""),
  });
  return {
    shell,
    async run(line: string) {
      screen = "";
      await shell.run(line);
      return screen;
    },
    change: (next: Workspace) => (workspace = next),
    workspace: () => workspace,
    builds: () => builds,
  };
}
const words = (line: string) =>
  parseLine(line).map(({ commands }) =>
    commands.map(({ words }) => words.map(({ text }) => text)),
  );

test("a line is read like in every shell", () => {
  assert.deepEqual(words(`a 'b  c' "d'e" f\\ g|h;i # no`), [
    [["a", "b  c", "d'e", "f g"], ["h"]],
    [["i"]],
  ]);
  const [{ commands }] = parseLine("sort <in >>out 2>&1");
  assert.deepEqual(
    [commands[0].input?.text, commands[0].output?.text],
    ["in", "out"],
  );
  assert.ok(commands[0].append && commands[0].merged);
  assert.deepEqual(
    parseLine("a && b || c").map(({ when }) => when),
    ["always", "worked", "failed"],
  );
  assert.deepEqual(words("cat list2>out"), [[["cat", "list2"]]]);
  assert.deepEqual(parseLine("  "), []);
  for (const line of ["|a", "a|", "a &&", "a <", "'a", "a &", "; a", "> b"])
    assert.throws(() => parseLine(line), ShellSyntaxError, line);
});

test("programs and tools are connected", async () => {
  const { run, shell } = open({
    "bin/count.c": ([to]) =>
      Array.from({ length: +to }, (_, i) => `${i + 1}\n`).join(""),
    "sum.c": (_, input) =>
      input.split("\n").reduce((sum, n) => sum + +n, 0) + "\n",
  });
  assert.equal(await run("count 4 | sum"), "10\n");
  assert.equal(await run("bin/count 12 | sort | head -n 3"), "1\n10\n11\n");
  assert.equal(
    await run("count 3 > a.txt; count 1 >> a.txt; cat a.txt"),
    "1\n2\n3\n1\n",
  );
  assert.equal(await run("sum < a.txt"), "7\n");
  assert.equal(await run("echo a.t* 'a.t*'"), "a.txt a.t*\n");
  assert.deepEqual(
    shell.unkept().map(({ name }) => name),
    ["a.txt"],
  );
  assert.equal(shell.complete("sum < a").names[0], "a.txt");
  assert.ok(shell.complete("cou").names.includes("count"));
});

test("a command follows only if the one before worked", async () => {
  const { run, shell } = open({ "p.c": () => "" });
  assert.equal(await run("p && echo yes || echo no"), "yes\n");
  assert.equal(await run("p fail && echo yes || echo $?"), "3\n");
  assert.match(await run("nothing; echo $?"), /nothing.*\n127\n/s);
  assert.match(await run("cat gone.txt"), /gone\.txt/);
  assert.equal(shell.code, 1);
  await run("echo 'a");
  assert.equal(shell.code, 2);
});

test("a program is built again only when a source changed", async () => {
  const { run, builds, change, workspace } = open({
    "p.c": () => "p\n",
    "notes.txt": "",
  });
  await run("p; p | wc");
  assert.equal(builds(), 1);
  const old = workspace();
  change({ ...old, files: old.files.map((file) => ({ ...file })) });
  await run("p");
  assert.equal(builds(), 2);
});

test("what the user types reaches programs and tools", async () => {
  const typed = ["hello", "b", "a", null];
  const { run } = open(
    { "loud.c": (_, input) => input.toUpperCase() + "\n" },
    typed,
  );
  assert.equal(await run("loud"), "HELLO\n");
  assert.equal(await run("sort"), "a\nb\n");
});

test("the tools do what their names say", async () => {
  const { run } = open({
    "a.txt": "b 2\na 10\nb 2\n",
    "src/x/deep.c": "",
    "src/y.c": "",
  });
  assert.equal(await run("ls"), "a.txt\nsrc/\n");
  assert.equal(await run("ls src"), "x/\ny.c\n");
  assert.equal(
    await run("tree"),
    ".\n|-- a.txt\n`-- src/\n    |-- x/\n    |   `-- deep.c\n    `-- y.c\n",
  );
  assert.equal(await run("wc a.txt"), "      3      6     13 a.txt\n");
  assert.equal(await run("grep -n 'b' a.txt"), "1:b 2\n3:b 2\n");
  assert.equal(await run("grep -vc b a.txt"), "1\n");
  assert.equal(
    await run("sort a.txt | uniq -c"),
    "      1 a 10\n      2 b 2\n",
  );
  assert.equal(await run("seq 2 | cat -n"), "     1  1\n     2  2\n");
  assert.equal(await run("seq 9 -4 0 | sort -n"), "1\n5\n9\n");
  assert.equal(await run("tail -1 a.txt"), "b 2\n");
  assert.match(await run("ls gone"), /gone/);
  assert.match(say("a ".repeat(60)), /^ _+\n(\| .{50} \|\n|\| .*\|\n)+ -+\n/);
});
