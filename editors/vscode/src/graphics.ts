import * as vscode from "vscode";
import type { Frame } from "../../../src/runtime/protocol";
/** The window of raylib and SDL programs in the built-in compiler. */
export class Graphics {
  show(_notebook: vscode.NotebookDocument, _frame: Frame) {}
}
