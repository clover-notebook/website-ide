import { fileBytes } from "../contents.ts";
import { t } from "../i18n/translate.ts";
import { isKept, keepFiles, type WrittenFile } from "../keepFiles.ts";
import type { Doc, Workspace } from "../model.ts";
import { basename } from "../paths.ts";
import type { AloneHost } from "../runtime/runAlone.ts";
import type { Event } from "../runtime/protocol.ts";
import { isRunnable } from "../workspace.ts";
import {
  parseLine,
  ShellSyntaxError,
  type Command,
  type Word,
} from "./parse.ts";
import { cleanPath, readers, ToolError, tools } from "./tools.ts";

// A small shell. The programs of the workspace are its commands, beside the
// usual tools. What they write stays here until the user keeps it.

export type Shows = Extract<
  Event,
  { type: "series" | "charts" | "picture" | "sound" }
>;
export type ShellHost = {
  workspace: () => Workspace;
  print: (text: string, mistake?: boolean) => void;
  /** Charts, pictures and sounds of a program. */
  show: (event: Shows) => void;
  /** A line that the user types, or null at the end. */
  ask: () => Promise<string | null>;
  build: (
    file: Doc,
  ) => Promise<{ bytes?: Uint8Array<ArrayBuffer>; text: string }>;
  start: (
    workspace: Workspace,
    file: Doc,
    bytes: Uint8Array<ArrayBuffer>,
    args: string[],
    input: Uint8Array | undefined,
    host: AloneHost,
  ) => () => void;
  /** Shows the window of a program and answers with its keys and mouse. */
  draw: AloneHost["answer"];
  clear: () => void;
};
type Result = { code: number; text: string };

// A program can print without an end while nothing shows it.
const longest = 4_000_000;
const encoder = new TextEncoder();

/** The name that starts a program: its path without the ending. */
const commandOf = (file: Doc) => file.name.replace(/\.[^./]+$/, "");
const others = ["clear", "help", "time"];
const isTool = (name: string) =>
  Object.hasOwn(tools, name) || others.includes(name);
class Stopped extends Error {}

export class Shell {
  private host: ShellHost;
  private written = new Map<string, Uint8Array>();
  private built = new Map<
    string,
    { of: Doc[]; bytes: Uint8Array<ArrayBuffer> }
  >();
  private stop?: () => void;
  /** How the last command ended. */
  code = 0;
  busy = false;

  constructor(host: ShellHost) {
    this.host = host;
  }

  /** The files of the workspace with what was written here. */
  private disk() {
    const files = [...this.written].map(([name, data]) => ({ name, data }));
    return files.length
      ? keepFiles(this.host.workspace(), files)
      : this.host.workspace();
  }
  /** What was written and is not in the workspace yet. */
  unkept(): WrittenFile[] {
    const workspace = this.host.workspace();
    return [...this.written]
      .map(([name, data]) => ({ name, data }))
      .filter((file) => !isKept(workspace, file));
  }
  forget() {
    this.written.clear();
  }

  programs() {
    return this.host.workspace().files.filter((f) => isRunnable(f) && !f.cells);
  }
  /** A program by its path, or by its name alone if only one has it. */
  private program(name: string) {
    const all = this.programs();
    const path = cleanPath(name);
    const exact = all.filter(
      (file) => commandOf(file) === path || file.name === path,
    );
    if (exact.length || name.includes("/")) return exact[0];
    const same = all.filter((file) => basename(commandOf(file)) === name);
    return same.length === 1 ? same[0] : undefined;
  }

  /** Whether this word starts one, and not a tool of the same name. */
  isProgram(name: string) {
    return !isTool(name) && !!this.program(name);
  }

  /** What can stand at the end of a line, for the Tab key. */
  complete(line: string): { from: number; names: string[] } {
    const from =
      Math.max(...[..." |;&<>"].map((sign) => line.lastIndexOf(sign))) + 1;
    const word = line.slice(from);
    const first = /(^|[|;&])\s*$/.test(line.slice(0, from));
    const files = this.disk().files.map(({ name }) => name);
    const names = first
      ? [
          ...this.programs().map((file) => {
            const name = basename(commandOf(file));
            return this.program(name) === file ? name : commandOf(file);
          }),
          ...Object.keys(tools),
          ...others,
        ]
      : [
          ...files,
          ...new Set(
            files.flatMap((name) =>
              [...name.matchAll(/\//g)].map((at) =>
                name.slice(0, at.index + 1),
              ),
            ),
          ),
        ];
    return {
      from,
      names: [...new Set(names)].filter((name) => name.startsWith(word)).sort(),
    };
  }

  async run(line: string) {
    this.busy = true;
    let steps;
    try {
      steps = parseLine(line);
      for (const { when, commands } of steps) {
        if (when === "worked" && this.code) continue;
        if (when === "failed" && !this.code) continue;
        this.code = await this.pipeline(commands);
      }
    } catch (error) {
      this.code = 2;
      if (error instanceof Stopped) {
        this.code = 130;
        this.host.print("^C\n", true);
      } else if (error instanceof ShellSyntaxError)
        this.host.print(
          t("The shell can't read {sign} here.", { sign: error.sign }) + "\n",
          true,
        );
      else
        this.host.print(
          (error instanceof Error ? error.message : String(error)) + "\n",
          true,
        );
    } finally {
      this.busy = false;
      this.stop = undefined;
    }
  }
  interrupt() {
    this.stop?.();
  }

  private expand(words: Word[]) {
    const files = this.disk().files.map(({ name }) => name);
    return words.flatMap(({ text, pattern }) => {
      const found =
        pattern && files.filter((name) => pattern.test(name)).sort();
      return found?.length ? found : [text === "$?" ? String(this.code) : text];
    });
  }
  private read(path: string) {
    const name = cleanPath(path);
    const file = this.disk().files.find((file) => file.name === name);
    if (!file) throw new ToolError(t("{file} does not exist", { file: path }));
    return fileBytes(file);
  }
  private write(path: string, text: string, append?: boolean) {
    const name = cleanPath(path);
    let before: Uint8Array = new Uint8Array();
    if (append && this.disk().files.some((file) => file.name === name))
      before = this.read(name);
    const added = encoder.encode(text);
    const data = new Uint8Array(before.length + added.length);
    data.set(before);
    data.set(added, before.length);
    this.written.set(name, data);
  }

  // One after the other: each program gets everything that the last one wrote.
  private async pipeline(commands: Command[]) {
    const timed = commands[0].words[0].text === "time" && commands[0].words[1];
    const start = performance.now();
    let input: string | undefined;
    let code = 0;
    for (let i = 0; i < commands.length; i++) {
      const command = commands[i];
      const words = this.expand(
        timed && !i ? command.words.slice(1) : command.words,
      );
      if (command.input)
        input = new TextDecoder().decode(this.read(command.input.text));
      const last = i === commands.length - 1;
      const result = await this.command(
        words,
        input,
        last && !command.output,
        command.merged,
      );
      code = result.code;
      input = result.text;
      if (command.output) {
        this.write(command.output.text, result.text, command.append);
        input = "";
      }
    }
    if (timed)
      this.host.print(((performance.now() - start) / 1000).toFixed(3) + " s\n");
    return code;
  }

  private async command(
    [name, ...args]: string[],
    input: string | undefined,
    visible: boolean,
    merged = false,
  ): Promise<Result> {
    const done = (text: string): Result => {
      if (visible) this.host.print(text);
      return { code: 0, text: visible ? "" : text };
    };
    if (name === "clear") {
      this.host.clear();
      return { code: 0, text: "" };
    }
    if (name === "help") return done(this.help());
    const tool = Object.hasOwn(tools, name) ? tools[name] : undefined;
    if (!tool) {
      const file = this.program(name);
      if (file) return this.start(file, args, input, visible, merged);
      this.host.print(
        t("{name} is not a command here. Try help.", { name }) + "\n",
        true,
      );
      return { code: 127, text: "" };
    }
    try {
      if (input === undefined && this.waits(name, args))
        input = await this.typed();
      const disk = this.disk();
      return done(
        tool.run(args, {
          input: input ?? "",
          read: (path) => new TextDecoder().decode(this.read(path)),
          files: () => disk.files.map((file) => file.name).sort(),
          size: (path) => this.read(path).length,
        }),
      );
    } catch (error) {
      if (!(error instanceof ToolError)) throw error;
      this.host.print(`${name}: ${error.message}\n`, true);
      return { code: 1, text: "" };
    }
  }
  private waits(name: string, args: string[]) {
    if (!readers.includes(name)) return false;
    // The number of head -n 5 is no file.
    const counts = name === "head" || name === "tail";
    const words = args.filter(
      (word, i) => !/^-./.test(word) && !(counts && args[i - 1] === "-n"),
    );
    return words.length < (name === "grep" ? 2 : 1);
  }
  /** Everything that the user types until the end of file. */
  private async typed() {
    let text = "";
    for (;;) {
      const line = await Promise.race([
        this.host.ask(),
        new Promise<never>((_, reject) => {
          this.stop = () => reject(new Stopped());
        }),
      ]);
      if (line === null) return text;
      text += line + "\n";
    }
  }

  private async start(
    file: Doc,
    args: string[],
    input: string | undefined,
    visible: boolean,
    merged: boolean,
  ): Promise<Result> {
    const { files } = this.host.workspace();
    const sources = files.filter((doc) => !doc.cells && !doc.bytes);
    let built = this.built.get(file.id);
    // A file is another object once it changes.
    if (
      built?.of.length !== sources.length ||
      built.of.some((doc, i) => doc !== sources[i])
    ) {
      const { bytes, text } = await this.host.build(file);
      if (!bytes) {
        this.host.print(text.trimEnd() + "\n", true);
        return { code: 1, text: "" };
      }
      built = { of: sources, bytes };
      this.built.set(file.id, built);
    }
    const { bytes } = built;
    return new Promise((resolve, reject) => {
      let text = "";
      const stop = this.host.start(
        this.disk(),
        file,
        bytes,
        args,
        input === undefined ? undefined : encoder.encode(input),
        {
          hear: (event) => {
            if (event.type === "output") {
              if (event.stderr && !merged) this.host.print(event.text, true);
              else if (visible) this.host.print(event.text);
              else if ((text += event.text).length > longest) {
                stop();
                reject(
                  Error(
                    t("{name} writes too much to pass on.", {
                      name: basename(file.name),
                    }),
                  ),
                );
              }
            } else if (event.type === "exit") {
              const disk = this.disk();
              for (const each of event.files)
                if (!isKept(disk, each)) this.written.set(each.name, each.data);
              resolve({ code: event.code, text });
            } else if (event.type === "failed") {
              this.host.print(event.message.trimEnd() + "\n", true);
              resolve({ code: 1, text });
            } else if (
              event.type === "series" ||
              event.type === "charts" ||
              event.type === "picture" ||
              event.type === "sound"
            )
              this.host.show(event);
          },
          answer: async (question) =>
            question.type === "input"
              ? // What came through a pipe or a file was all.
                { input: input === undefined ? await this.host.ask() : null }
              : this.host.draw!(question),
        },
      );
      this.stop = () => {
        stop();
        reject(new Stopped());
      };
    });
  }

  private help() {
    const programs = this.programs().map(({ name }) => name);
    const own = this.complete("").names.filter((name) => !isTool(name));
    return [
      t("Your programs are commands:"),
      ...(programs.length
        ? own.map((name) => "  " + name)
        : ["  " + t("none yet")]),
      "",
      t("These are here too:"),
      ...Object.values(tools).map(({ usage }) => "  " + usage),
      "  time command…",
      "  clear",
      "",
      t("Connect them:"),
      "  a | b      a > file   a >> file",
      "  a < file   a && b     a ; b",
      "",
    ].join("\n");
  }
}
