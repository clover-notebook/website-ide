import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { projectOptions } from "../../../src/project/projectOptions.ts";
import { diagnostics } from "../../../src/notebook.ts";
import {
  clockArguments,
  clocksFor,
  compileArguments,
  linkArguments,
  readsInput,
  type BuildOptions,
} from "../../cells/arguments.ts";
import { withCompilerInPath, type Compiler } from "../../cells/find.ts";
import { runProgram } from "../../cells/program.ts";
import type { Built, Engine, Job } from "./engine.ts";

const windows = process.platform === "win32";
type Said = { failed: boolean; text: string };

/** Builds and runs notebooks with a compiler of this computer. */
export class InstalledEngine implements Engine {
  private readonly folder = mkdtempSync(join(tmpdir(), "clover-notebook-"));
  private builds = 0;
  readonly compiler: Compiler;
  // The folder with the headers and sources of ours.
  private readonly own: string;

  constructor(compiler: Compiler, own: string) {
    this.compiler = compiler;
    this.own = own;
  }

  private async options(job: Job): Promise<BuildOptions> {
    const root = job.project.root.fsPath;
    const files = await job.project.readOptions();
    const { include, defines, problem } = projectOptions(files, job.name);
    if (problem) throw Error(problem);
    const { settings } = job;
    return {
      ...settings,
      include: [
        ...include.map((folder) => join(root, folder)),
        ...settings.includePath.map((folder) => resolve(root, folder)),
      ],
      defines: [...defines, ...settings.defines],
    };
  }

  private async arguments(job: Job) {
    const root = job.project.root.fsPath;
    const options = await this.options(job);
    return {
      options,
      compile: compileArguments(
        options,
        job.language,
        this.compiler.kind,
        [join(root, dirname(job.name)), root],
        join(this.own, "include"),
      ),
    };
  }

  private compilerFor({ language }: Job) {
    const path = language === "c" ? this.compiler.c : this.compiler.cpp;
    if (!path)
      throw Error(
        `${this.compiler.name} has no compiler for ${language === "c" ? "C" : "C++"} here.`,
      );
    return path;
  }

  private call(path: string, args: string[], signal: AbortSignal, input = "") {
    return new Promise<Said>((done, refuse) => {
      const child = execFile(
        path,
        args,
        {
          cwd: this.folder,
          signal,
          windowsHide: true,
          maxBuffer: 16 * 1024 * 1024,
          // Messages in other languages could not be read.
          env: withCompilerInPath({ ...process.env, LC_ALL: "C" }, path),
        },
        (error, stdout, stderr) => {
          if (error && typeof error.code === "string" && !signal.aborted)
            refuse(Error(`${path} could not start: ${error.message}`));
          else done({ failed: !!error, text: stdout + stderr });
        },
      );
      child.stdin?.on("error", () => {});
      child.stdin?.end(input);
    });
  }

  // Clover's own sources are compiled once, with the C compiler of the same kind.
  private readonly objects = new Map<string, Promise<string>>();
  private object(source: string, flags: string[], job: Job) {
    const path = this.compiler.c ?? this.compilerFor(job);
    const key = createHash("sha256")
      .update(JSON.stringify([source, flags, path]))
      .digest("hex")
      .slice(0, 16);
    let ready = this.objects.get(key);
    if (!ready) {
      const object = join(this.folder, key + ".o");
      ready = this.call(
        path,
        [
          ...["-x", "c", "-c", "-O1", "-w", ...flags],
          ...["-I", join(this.own, "include")],
          ...[join(this.own, source), "-o", object],
        ],
        new AbortController().signal,
      ).then(({ failed, text }) => {
        if (failed)
          throw Error(`${path} could not compile ${source}.\n${text}`);
        return object;
      });
      this.objects.set(key, ready);
      ready.catch(() => this.objects.delete(key));
    }
    return ready;
  }

  private target?: Promise<string>;
  private async clocks(job: Job) {
    this.target ??= this.call(
      this.compilerFor(job),
      ["-dumpmachine"],
      new AbortController().signal,
    ).then(({ text }) => text);
    return clocksFor(await this.target);
  }

  async build(job: Job, signal: AbortSignal): Promise<Built> {
    const path = this.compilerFor(job);
    const { options, compile } = await this.arguments(job);
    const folder = join(this.folder, String(++this.builds));
    await mkdir(folder);
    const source = join(
      folder,
      job.language === "c" ? "notebook.c" : "notebook.cpp",
    );
    await writeFile(source, job.code);
    const includes = (header: string) =>
      new RegExp(`#\\s*include\\s*[<"]${header}[>"]`).test(job.code);
    const clocks = await this.clocks(job);
    const libstdcxx = job.language === "c++" && this.compiler.kind === "gcc";
    const attempt = async (everything: boolean, repeats = clocks) => {
      const program = join(
        folder,
        `notebook-${everything}-${repeats}` + (windows ? ".exe" : ""),
      );
      const shows = ["plot", "picture", "sound"]
        .filter((name) => everything || includes(name + "\\.h"))
        .map((name) => "-DCLOVER_" + name.toUpperCase());
      const objects = [
        this.object("clover_cells.c", shows, job),
        ...(repeats === "none"
          ? []
          : [
              this.object(
                "clover_clocks.c",
                libstdcxx ? ["-DCLOVER_LIBSTDCXX"] : [],
                job,
              ),
            ]),
        ...(includes("cJSON\\.h") && !(await this.has(job, "cJSON.c"))
          ? [this.object("cJSON.c", [], job)]
          : []),
        ...(includes("stb_ds\\.h") &&
        !/^\s*#\s*define\s+STB_DS_IMPLEMENTATION\b/m.test(job.code)
          ? [this.object("stb_ds.c", [], job)]
          : []),
      ];
      const said = await this.call(
        path,
        [
          ...(repeats === "header"
            ? ["-include", join(this.own, "clover_clocks.h")]
            : []),
          ...compile,
          source,
          ...(await Promise.all(objects)),
          ...["-o", program],
          ...(repeats === "linker" ? clockArguments(windows, libstdcxx) : []),
          ...linkArguments(options, process.platform),
        ],
        signal,
      );
      return { program, ...said };
    };
    let result = await attempt(false);
    // A header of the project can include ours.
    if (
      result.failed &&
      /undefined (reference|symbol).*\b_?(plot(_\w+)?|show_picture|play_sound)\b/i.test(
        result.text,
      )
    )
      result = await attempt(true);
    // The user can have chosen a linker or a library that this doesn't fit.
    if (result.failed && /__(real|wrap)_|--wrap/.test(result.text))
      result = await attempt(true, "none");
    const { text, problems } = diagnostics(result.text, job.code);
    // The folder of the build says nothing to anyone.
    const shown = text.replaceAll(folder + (windows ? "\\" : "/"), "");
    if (result.failed) {
      this.remove(folder);
      return { text: shown || "The build failed.", problems };
    }
    const { settings, project } = job;
    const cwd = resolve(project.root.fsPath, settings.cwd);
    return {
      text: shown,
      problems,
      program: {
        run: async ({ previous, ...run }) => {
          if (!(await stat(cwd).catch(() => undefined))?.isDirectory())
            throw Error(
              `The folder to run in doesn’t exist: ${cwd}. Change the setting cloverNotebook.cwd.`,
            );
          await runProgram({
            ...run,
            previous,
            folder,
            path: result.program,
            args: settings.programArgs,
            cwd,
            env: withCompilerInPath({ ...process.env, ...settings.env }, path),
            reads: readsInput(job.code),
          });
          this.remove(folder);
        },
      },
    };
  }

  private async has(job: Job, name: string) {
    const path = join(job.project.root.fsPath, dirname(job.name), name);
    return !!(await stat(path).catch(() => undefined));
  }

  /** The mistakes that the compiler finds, without building anything. */
  async check(job: Job, signal: AbortSignal) {
    const { compile } = await this.arguments(job);
    const language = job.language === "c" ? "c" : "c++";
    const { text } = await this.call(
      this.compilerFor(job),
      [...compile, "-fsyntax-only", "-x", language, "-"],
      signal,
      job.code,
    );
    return diagnostics(text, job.code).problems;
  }

  private remove(folder: string) {
    try {
      rmSync(folder, { recursive: true, force: true });
    } catch {
      // Windows still holds a program that just ended. It goes with the rest.
    }
  }

  dispose() {
    if (isAbsolute(this.folder)) this.remove(this.folder);
  }
}
