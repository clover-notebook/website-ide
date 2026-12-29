import * as vscode from "vscode";
import { liveCheck } from "../../../src/editor/liveCheck";
import { explainCells } from "../../../src/notebook";
import { describe } from "./format";
import type { Kernels } from "./kernels";
import type { Mistakes } from "./mistakes";
import type { Runner } from "./runner";
import { settingsFor } from "./settings";

const pause = 600;

/** Shows mistakes once the user stops typing, with the notebook's compiler. */
export class LiveMistakes {
  private readonly waiting = new Map<
    string,
    { timer: NodeJS.Timeout; abort: AbortController }
  >();

  constructor(
    private readonly kernels: Kernels,
    private readonly runner: Runner,
    private readonly mistakes: Mistakes,
  ) {}

  stop(notebook: vscode.NotebookDocument) {
    const key = notebook.uri.toString();
    const last = this.waiting.get(key);
    clearTimeout(last?.timer);
    last?.abort.abort();
    this.waiting.delete(key);
  }

  /** Only a change of the code counts, not one of an output. */
  changed({
    notebook,
    cellChanges,
    contentChanges,
  }: vscode.NotebookDocumentChangeEvent) {
    if (
      !contentChanges.length &&
      !cellChanges.some(({ document, metadata }) => document || metadata)
    )
      return;
    this.stop(notebook);
    const abort = new AbortController();
    const timer = setTimeout(() => {
      void this.check(notebook, abort.signal).catch(() => {
        // A build says what is wrong.
      });
    }, pause);
    this.waiting.set(notebook.uri.toString(), { timer, abort });
  }

  private async check(notebook: vscode.NotebookDocument, signal: AbortSignal) {
    const on = vscode.workspace
      .getConfiguration("cloverNotebook", notebook.uri)
      .get("checkWhileTyping", true);
    const engine = this.kernels.engineOf(notebook);
    if (!on || !engine || notebook.isClosed || this.runner.isRunning(notebook))
      return;
    const cells = notebook.getCells();
    const { project, name, doc, language } = describe(notebook);
    const program = liveCheck(doc, [], this.runner.steps(notebook));
    if (!program) return this.mistakes.clear(notebook);
    const settings = settingsFor(notebook.uri);
    const problems = await engine.check(
      { name, language, code: program.code, project, settings },
      signal,
    );
    if (!problems || signal.aborted || this.runner.isRunning(notebook)) return;
    this.mistakes.show(notebook, cells, explainCells(program.place(problems)));
  }

  dispose() {
    for (const { timer, abort } of this.waiting.values()) {
      clearTimeout(timer);
      abort.abort();
    }
  }
}
