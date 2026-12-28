import * as vscode from "vscode";
import { cellIndex, type Problem } from "../../../src/notebook";
import { Project } from "./project";

const severities = {
  error: vscode.DiagnosticSeverity.Error,
  warning: vscode.DiagnosticSeverity.Warning,
  note: vscode.DiagnosticSeverity.Information,
};

/** Shows what compilers say in the cells, and in Problems. */
export class Mistakes {
  private readonly all =
    vscode.languages.createDiagnosticCollection("Clover Notebook");
  private readonly places = new Map<string, vscode.Uri[]>();

  dispose() {
    this.all.dispose();
  }

  clear(notebook: vscode.NotebookDocument) {
    const key = notebook.uri.toString();
    for (const uri of this.places.get(key) ?? []) this.all.delete(uri);
    this.places.delete(key);
  }

  /** `cells` are those from when the program was made. */
  show(
    notebook: vscode.NotebookDocument,
    cells: vscode.NotebookCell[],
    problems: Problem[],
    // The cell of each step, for a step whose cell has changed since.
    steps: number[] = [],
  ) {
    this.clear(notebook);
    const project = new Project(notebook.uri);
    const found = new Map<
      string,
      { uri: vscode.Uri; list: vscode.Diagnostic[] }
    >();
    let latest: vscode.Diagnostic | undefined;
    for (const problem of problems) {
      const { file, line, col, severity, hint } = problem;
      const step = /^execution-(\d+)\./.exec(file);
      const index = step ? steps[Number(step[1]) - 1] : cellIndex(file);
      const document = index === undefined ? undefined : cells[index]?.document;
      let uri = document?.uri;
      if (!uri && file && !step)
        try {
          uri = /^([a-z]:)?[\\/]/i.test(file)
            ? vscode.Uri.file(file)
            : project.uriOf(file);
        } catch {
          continue;
        }
      if (!uri || document?.isClosed) continue;
      const row = Math.max(0, line - 1);
      const start = new vscode.Position(
        row,
        characterAt(document, row, col - 1),
      );
      const range =
        document?.getWordRangeAtPosition(start) ??
        new vscode.Range(start, start.translate(0, 1));
      const text = problem.message + (hint ? `\n${hint}` : "");
      if (severity === "note" && latest) {
        latest.relatedInformation = [
          ...(latest.relatedInformation ?? []),
          new vscode.DiagnosticRelatedInformation(
            new vscode.Location(uri, range),
            text,
          ),
        ];
        continue;
      }
      latest = new vscode.Diagnostic(range, text, severities[severity]);
      latest.source = "Clover Notebook";
      const known = found.get(uri.toString()) ?? { uri, list: [] };
      known.list.push(latest);
      found.set(uri.toString(), known);
    }
    for (const { uri, list } of found.values()) this.all.set(uri, list);
    this.places.set(
      notebook.uri.toString(),
      [...found.values()].map(({ uri }) => uri),
    );
  }
}

// Compilers count bytes, and VS Code counts UTF-16 units.
function characterAt(
  document: vscode.TextDocument | undefined,
  row: number,
  byte: number,
) {
  if (!document || row >= document.lineCount) return Math.max(0, byte);
  const { text } = document.lineAt(row);
  return Buffer.from(text).subarray(0, Math.max(0, byte)).toString().length;
}
