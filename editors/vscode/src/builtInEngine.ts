import { join } from "node:path";
import { MessageChannel, Worker } from "node:worker_threads";
import * as vscode from "vscode";
import { fileBytes } from "../../../src/contents";
import { isHeader } from "../../../src/language";
import { projectOptions } from "../../../src/project/projectOptions";
import type {
  Answer,
  Build,
  CheckQuery,
  CompletionQuery,
  Compiled,
  Event,
  Execute,
} from "../../../src/runtime/protocol";
import { site } from "./builtIn/site";
import type { Problem } from "../../../src/notebook";
import type { Built, Engine, Job, Run } from "./engine";
import { builtInSettings } from "./settings";

/** The Clang of the website. It makes WebAssembly, which runs in a worker. */
export class BuiltInEngine implements Engine {
  private worker: Worker | undefined;

  // The folder of the extension.
  constructor(private readonly folder: string) {}

  compiler() {
    if (this.worker) return this.worker;
    const worker = new Worker(join(this.folder, "compiler.js"));
    this.worker = worker;
    worker.once("exit", () => {
      if (this.worker === worker) this.worker = undefined;
    });
    // A failure also ends the worker, and the build then says so.
    worker.on("error", () => {});
    return worker;
  }

  async program(job: Job): Promise<Build> {
    const files = await job.project.readHeaders();
    const { include, defines, problem } = projectOptions(files, job.name);
    if (problem) throw Error(problem);
    const { settings } = job;
    return {
      base: site + "toolchain/",
      notebook: true,
      // The same as on the website, so that #include starts beside the notebook.
      fileName: job.name.replace(
        /\.[^.]+$/,
        job.language === "c" ? ".c" : ".cpp",
      ),
      code: job.code,
      files: files
        .filter((file) => isHeader(file.name))
        .map((file) => ({ path: file.name, content: file.source })),
      settings: builtInSettings(settings),
      include: [...include, ...settings.includePath],
      defines: [...defines, ...settings.defines],
      checked: settings.sanitizers,
    };
  }

  async build(job: Job, signal: AbortSignal): Promise<Built> {
    const build = await this.program(job);
    const worker = this.compiler();
    const compiled = await new Promise<Compiled>((resolve, reject) => {
      const stop = () => {
        void worker.terminate();
        this.worker = undefined;
      };
      const done = () => {
        signal.removeEventListener("abort", stop);
        worker.off("message", receive);
        worker.off("exit", ended);
      };
      const receive = (message: Compiled) => {
        if (message.type === "loading" || message.type === "compiling") return;
        done();
        resolve(message);
      };
      const ended = () => {
        done();
        reject(Error("The built-in compiler stopped. Run the cell again."));
      };
      signal.addEventListener("abort", stop, { once: true });
      worker.on("message", receive);
      worker.once("exit", ended);
      worker.postMessage(build);
    });
    if (compiled.type === "failed") throw Error(compiled.message);
    if (compiled.type !== "compiled") throw Error("Unexpected answer.");
    const { bytes, text, problems } = compiled;
    return {
      text,
      problems,
      program: bytes && { run: (run) => this.run(job, build, bytes, run) },
    };
  }

  /** Asks Clang what it knows about a place, or the mistakes in a program.
   * Returns nothing when a newer question or a run came first. */
  private async ask<Reply>(
    job: Job,
    question: (reply: MessagePort) => Partial<CompletionQuery & CheckQuery>,
  ) {
    const build = await this.program(job);
    const worker = this.compiler();
    const { port1, port2 } = new MessageChannel();
    return new Promise<Reply | undefined>((resolve) => {
      const finish = (reply?: Reply) => {
        clearTimeout(timer);
        worker.off("exit", ended);
        port1.close();
        resolve(reply || undefined);
      };
      const ended = () => finish();
      const timer = setTimeout(finish, 30_000);
      worker.once("exit", ended);
      port1.once("message", finish);
      const query = question(port2 as unknown as MessagePort);
      worker.postMessage({ ...build, ...query }, [port2]);
    });
  }
  complete(
    job: Job,
    place: Omit<CompletionQuery["completion"], "reply" | "language">,
  ) {
    const { language } = job;
    return this.ask<string>(job, (reply) => ({
      completion: { ...place, language, reply },
    }));
  }
  async check(job: Job) {
    const { language } = job;
    return this.ask<Problem[]>(job, (reply) => ({
      check: { language, header: false, reply },
    }));
  }

  private async run(
    job: Job,
    build: Build,
    bytes: Uint8Array<ArrayBuffer>,
    run: Run,
  ) {
    const files = await job.project.readAll();
    const worker = new Worker(join(this.folder, "run.js"));
    await new Promise<void>((resolve) => {
      let ended = false;
      const finish = () => {
        if (ended) return;
        ended = true;
        run.signal.removeEventListener("abort", finish);
        void worker.terminate();
        resolve();
      };
      run.signal.addEventListener("abort", finish, { once: true });
      const answer = (reply: Answer) => worker.postMessage(reply);
      worker.on("error", (error: Error) => {
        if (!ended) run.send({ type: "failed", message: error.message });
        finish();
      });
      worker.on("message", (event: Event) => {
        if (ended) return;
        if (event.type === "input")
          return void run.ask().then((input) => ended || answer({ input }));
        // Without a window, nothing is pressed.
        if (event.type === "frame")
          answer({ controls: { x: 0, y: 0, keys: [], buttons: 0 } });
        if (event.type === "exit") {
          void keepFiles(job, event.files);
        }
        run.send(event);
        if (event.type === "exit" || event.type === "failed") finish();
      });
      worker.postMessage({
        fileName: build.fileName,
        bytes,
        args: job.settings.programArgs,
        files: files
          .filter((file) => !file.cells)
          .map((file) => ({ path: file.name, data: fileBytes(file) })),
        bridge: "",
        checked: build.checked,
        notebook: {
          count: run.count,
          previous: run.previous,
          ordered: run.ordered,
          livesOn: run.livesOn,
        },
      } satisfies Execute);
      if (run.signal.aborted) finish();
    });
  }

  dispose() {
    void this.worker?.terminate();
  }
}

/** A program in the built-in compiler writes to a copy of the project. What it
 * wrote goes into the project, as with every other compiler. */
async function keepFiles(
  { project }: Job,
  files: { name: string; data: Uint8Array }[],
) {
  for (const { name, data } of files)
    try {
      await vscode.workspace.fs.writeFile(project.uriOf(name), data);
    } catch (error) {
      void vscode.window.showWarningMessage(
        `Could not write ${name}: ${error instanceof Error ? error.message : error}`,
      );
    }
}
