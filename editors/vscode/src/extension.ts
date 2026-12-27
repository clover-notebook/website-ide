import * as vscode from "vscode";
import { Memory } from "./memory";
import { NotebookEditors } from "./notebookEditor";
import { startServer } from "./server";

export function activate(context: vscode.ExtensionContext) {
  const server = startServer(context.asAbsolutePath("page"));
  const editors = new NotebookEditors(server, new Memory(context));
  const { registerCommand } = vscode.commands;
  context.subscriptions.push(
    { dispose: () => void server.then((running) => running.dispose()) },
    vscode.window.registerCustomEditorProvider(NotebookEditors.type, editors, {
      // Variables of a session would be lost with every change of tab.
      webviewOptions: { retainContextWhenHidden: true },
    }),
    registerCommand("clover-notebook.new", () => create("ccnb")),
    registerCommand("clover-notebook.newCpp", () => create("cppcnb")),
    registerCommand("clover-notebook.runAll", () =>
      editors.send({ type: "run-all" }),
    ),
    registerCommand("clover-notebook.stop", () =>
      editors.send({ type: "stop" }),
    ),
  );
}

async function create(extension: "ccnb" | "cppcnb") {
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  const uri = await vscode.window.showSaveDialog({
    title: "New notebook",
    saveLabel: "Create",
    defaultUri: folder && vscode.Uri.joinPath(folder, "notebook." + extension),
    filters: {
      [extension === "ccnb" ? "C notebook" : "C++ notebook"]: [extension],
    },
  });
  if (!uri) return;
  // Clover reads an empty file as an empty notebook.
  await vscode.workspace.fs.writeFile(uri, new Uint8Array());
  await vscode.commands.executeCommand(
    "vscode.openWith",
    uri,
    NotebookEditors.type,
  );
}
