import * as vscode from "vscode";
import {
  cellIndex,
  explainCells,
  planNotebook,
  type Problem,
  type Step,
} from "../../../src/notebook";
import type { Event, Frame, Trace } from "../../../src/runtime/protocol";
import { catalogOf } from "../../../src/catalog";
import type { Language } from "../../../src/language";
import type { Doc, ExecutionMode } from "../../../src/model";
import type { Engine, Job } from "./engine";
import {
  chartsOutput,
  describe,
  pictureOutput,
  soundType,
  textOutput,
  type NotebookMetadata,
  type OutputMetadata,
} from "./format";
import { settingsFor } from "./settings";
import type { Mistakes } from "./mistakes";
import type { Graphics, Window } from "./graphics";

type Session = {
  steps: Step[];
  traces: Trace[];
  // Another compiler starts over: what it was told is not the same.
  controller: string;
};
const message = (error: unknown) =>
  error instanceof Error ? error.message : String(error);
const { stdout, stderr } = vscode.NotebookCellOutputItem;

export const modeOf = (notebook: vscode.NotebookDocument): ExecutionMode =>
  (notebook.metadata as NotebookMetadata).executionMode ?? "free";

/** Runs the cells of all notebooks, and keeps their sessions. */
export class Runner {
  private readonly sessions = new Map<string, Session>();
  private readonly orders = new Map<string, number>();
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly running = new Map<string, AbortController>();

  constructor(
    private readonly mistakes: Mistakes,
    private readonly graphics: Graphics,
  ) {}

  /** What a notebook ran so far, for what the next cell can use. */
  steps = (notebook: vscode.NotebookDocument) =>
    this.sessions.get(notebook.uri.toString())?.steps;

  restart(notebook: vscode.NotebookDocument) {
    this.interrupt(notebook);
    this.forget(notebook);
  }
  forget(notebook: vscode.NotebookDocument) {
    const key = notebook.uri.toString();
    this.sessions.delete(key);
    this.orders.delete(key);
  }
  isRunning = (notebook: vscode.NotebookDocument) =>
    this.running.has(notebook.uri.toString());
  interrupt(notebook: vscode.NotebookDocument) {
    this.running.get(notebook.uri.toString())?.abort();
  }

  /** Runs these cells after those that still run. */
  execute(
    engine: Engine,
    controller: vscode.NotebookController,
    notebook: vscode.NotebookDocument,
    cells: vscode.NotebookCell[],
    mode = modeOf(notebook),
  ) {
    const key = notebook.uri.toString();
    const abort = new AbortController();
    const next = (this.queues.get(key) ?? Promise.resolve()).then(async () => {
      this.running.set(key, abort);
      try {
        const all = notebook
          .getCells()
          .filter((cell) => cell.kind === vscode.NotebookCellKind.Code);
        const run = (selected?: vscode.NotebookCell) =>
          this.run(engine, controller, notebook, selected, mode, abort.signal);
        // All cells are one program, which starts fresh.
        if (cells.length > 1 && cells.length === all.length) await run();
        else if (mode === "top-to-bottom") await run(cells.at(-1));
        else for (const cell of cells) if (!(await run(cell))) break;
      } finally {
        this.running.delete(key);
      }
    });
    this.queues.set(key, next);
    return next;
  }

  /** Returns whether all of it went well. */
  private async run(
    engine: Engine,
    controller: vscode.NotebookController,
    notebook: vscode.NotebookDocument,
    selected: vscode.NotebookCell | undefined,
    mode: ExecutionMode,
    signal: AbortSignal,
  ) {
    if (signal.aborted) return false;
    const key = notebook.uri.toString();
    const cells = notebook.getCells();
    const { project, name, doc, language } = describe(notebook);
    const ordered = mode === "top-to-bottom";
    // "Run through this cell" is ordered, but Free mode goes on from there.
    const livesOn = modeOf(notebook) === "free";
    if (this.sessions.get(key)?.controller !== controller.id)
      this.forget(notebook);
    const session = this.sessions.get(key);
    let plan: ReturnType<typeof planNotebook>;
    try {
      plan = planNotebook(doc.cells!, selected?.index, session?.steps, mode, {
        language,
        livesOn,
      });
    } catch (error) {
      void vscode.window.showErrorMessage(message(error));
      return false;
    }
    if (ordered || selected === undefined) this.forget(notebook);

    const shown = new Map<number, CellOutput>();
    for (const index of plan.indices.slice(plan.replay))
      shown.set(
        index,
        new CellOutput(
          controller.createNotebookCellExecution(cells[index]),
          doc.cells![index].source,
        ),
      );
    const first = plan.indices[plan.replay];
    let current = shown.get(first)!;
    let order = this.orders.get(key) ?? 0;
    // Of several cells, none seems to run while they are compiled.
    if (shown.size === 1) current.start();
    const stopped = () => current.end(false);
    signal.addEventListener("abort", stopped, { once: true });
    let good = false;
    let timer: NodeJS.Timeout | undefined;
    let late = false;
    const settings = settingsFor(notebook.uri);
    const limited = new AbortController();
    const window = this.graphics.window();
    const arm = () => {
      clearTimeout(timer);
      if (settings.timeLimit)
        timer = setTimeout(() => {
          late = true;
          limited.abort();
        }, settings.timeLimit * 1000);
    };
    try {
      const job: Job = {
        name,
        language,
        code: plan.source,
        project,
        settings,
      };
      const built = await engine.build(job, signal);
      if (signal.aborted) return false;
      const problems = explainCells(built.problems);
      this.mistakes.show(notebook, cells, problems, plan.indices);
      if (!built.program) {
        // The cell with the mistake says what is wrong.
        const wrong = problems.find((p) => p.severity === "error");
        const at = wrong && cellIndex(wrong.file);
        const place = (at !== undefined && shown.get(at)) || current;
        if (place !== current) current.end(undefined);
        current = place;
        current.start();
        current.write(built.text, true);
        const header =
          !controller.id.endsWith(".built-in") &&
          missingHeader(built.text, language);
        if (header)
          current.note(
            `${header} isn’t installed for this compiler. Built-in Clang has it: click the compiler at the top right to change it.`,
          );
        return false;
      }
      arm();
      await built.program.run({
        count: plan.steps.length,
        previous: plan.replay ? session!.traces : [],
        ordered: !livesOn,
        livesOn: livesOn && language === "c++",
        signal: AbortSignal.any([signal, limited.signal]),
        ask: async () => {
          clearTimeout(timer);
          const line = await askForLine(current.lastLine, signal);
          arm();
          if (line !== null) current.write(line + "\n", false, true);
          return line;
        },
        controls: () => window.take(),
        send: (event) => {
          if (event.type === "cell") {
            const next = shown.get(plan.indices[event.index])!;
            if (next !== current) current.end(true);
            current = next;
            current.start();
            current.order(++order);
          } else if (event.type === "frame") current.picture(window, event);
          else current.receive(event);
          if (event.type === "exit" && event.code === 0) {
            if (event.traces) {
              good = true;
              this.sessions.set(key, {
                controller: controller.id,
                steps: plan.steps,
                traces: [
                  ...(plan.replay ? session!.traces : []),
                  ...event.traces,
                ],
              });
            } else if (!livesOn) good = true;
            else
              current.note(
                "The program ended early, so the session is as it was before this cell.",
              );
          }
        },
      });
      if (late) current.note(`Stopped after ${settings.timeLimit} seconds.`);
      return good;
    } catch (error) {
      if (!signal.aborted) current.note(message(error));
      return false;
    } finally {
      clearTimeout(timer);
      window.close();
      signal.removeEventListener("abort", stopped);
      this.orders.set(key, order);
      current.end(good);
      for (const output of shown.values()) output.end(undefined);
    }
  }
}

/** A header that the compiler didn't find, but that the built-in one has. */
function missingHeader(text: string, language: Language) {
  const [, gcc, clang] =
    /fatal error: (?:(\S+): No such file|'([^']+)' file not found)/.exec(
      text,
    ) ?? [];
  const header = gcc ?? clang;
  return catalogOf(language, true).find(
    (entry) => entry.header === header && !entry.blocked,
  )?.header;
}

/** What one cell shows while it runs. */
class CellOutput {
  private started = false;
  private ended = false;
  private changes: Thenable<unknown> = Promise.resolve();
  // The output that more text goes to.
  private open:
    { output: vscode.NotebookCellOutput; error: boolean } | undefined;
  private window: Window | undefined;
  private readonly metadata: OutputMetadata;
  lastLine = "";

  constructor(
    private readonly execution: vscode.NotebookCellExecution,
    source: string,
  ) {
    this.metadata = { ran: source };
  }

  start() {
    if (this.started || this.ended) return;
    this.started = true;
    this.execution.start(Date.now());
    this.changes = this.changes.then(() => this.execution.clearOutput());
  }
  order(order: number | undefined) {
    if (!this.ended) this.execution.executionOrder = order;
  }
  /** `good` is undefined for a cell that wasn't reached. */
  end(good: boolean | undefined) {
    if (this.ended) return;
    // VS Code only ends what has started.
    if (!this.started) this.execution.start();
    this.ended = true;
    const now = this.started ? Date.now() : undefined;
    const { output } = this.window ?? {};
    const last = this.window?.item();
    // Otherwise the first picture is back after scrolling.
    if (output && last)
      this.changes = this.changes.then(() =>
        this.execution.replaceOutputItems(last, output),
      );
    // It ignores what arrives after the end.
    this.changes = this.changes.then(
      () => this.execution.end(good, now),
      () => this.execution.end(good, now),
    );
  }

  private add(output: vscode.NotebookCellOutput) {
    if (this.ended) return;
    this.changes = this.changes.then(() => this.execution.appendOutput(output));
  }
  /** `typed` is what the user answered. It isn't part of the output. */
  write(text: string, error: boolean, typed = false) {
    if (!text || this.ended) return;
    this.lastLine = (this.lastLine + text).split("\n").at(-1)!;
    if (this.open?.error === error && !typed) {
      const { output } = this.open;
      const item = error ? stderr(text) : stdout(text);
      this.changes = this.changes.then(() =>
        this.execution.appendOutputItems(item, output),
      );
      return;
    }
    const output = textOutput(
      text,
      error,
      typed ? { ...this.metadata, extra: true } : this.metadata,
    );
    this.open = typed ? undefined : { output, error };
    this.add(output);
  }
  /** Shows the window of a program, which stays the same output. */
  picture(window: Window, frame: Frame) {
    const output = window.show(frame, this.metadata);
    if (!output) return;
    this.open = undefined;
    this.window = window;
    this.add(output);
  }
  /** Says something of ours, which the file doesn't keep. */
  note(text: string) {
    this.start();
    this.open = undefined;
    this.add(textOutput(text + "\n", true, { ...this.metadata, extra: true }));
  }

  receive(event: Event) {
    const { metadata } = this;
    switch (event.type) {
      case "output":
        return this.write(event.text, event.stderr);
      case "series":
        this.open = undefined;
        return this.add(
          chartsOutput({ series: event.series, charts: [] }, metadata),
        );
      case "charts":
        this.open = undefined;
        return this.add(
          chartsOutput({ series: [], charts: event.charts }, metadata),
        );
      case "picture":
        this.open = undefined;
        return this.add(pictureOutput(event.picture, metadata));
      case "sound": {
        this.open = undefined;
        const { title, wav } = event.sound;
        return this.add(
          new vscode.NotebookCellOutput(
            [new vscode.NotebookCellOutputItem(wav, soundType)],
            { ...metadata, title },
          ),
        );
      }
      case "failed":
        return this.write(
          (this.lastLine ? "\n" : "") + event.message + "\n",
          true,
        );
      case "exit":
        if (event.leaks?.length)
          this.note(
            event.leaks
              .map(({ line, message }) => `Line ${line}: ${message}`)
              .join("\n"),
          );
        if (event.code !== 0)
          this.note(`The program ended with exit code ${event.code}.`);
    }
  }
}

async function askForLine(prompt: string, signal: AbortSignal) {
  const cancel = new vscode.CancellationTokenSource();
  const stop = () => cancel.cancel();
  signal.addEventListener("abort", stop, { once: true });
  try {
    const line = await vscode.window.showInputBox(
      {
        title: prompt.trim() || "The program waits for input",
        ignoreFocusOut: true,
      },
      cancel.token,
    );
    return line ?? null;
  } finally {
    signal.removeEventListener("abort", stop);
    cancel.dispose();
  }
}

export type { Doc, Problem };
