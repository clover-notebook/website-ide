import * as vscode from "vscode";
import type { ExecutionMode } from "../../../src/model";
import {
  CloverSerializer,
  languageId,
  type CellMetadata,
  type NotebookMetadata,
} from "./format";
import { Graphics } from "./graphics";
import { Kernels, notebookTypes } from "./kernels";
import { LiveMistakes } from "./liveMistakes";
import { Mistakes } from "./mistakes";
import { watchFiles } from "./project";
import { modeOf, Runner } from "./runner";
import { Typing } from "./typing";

const isOurs = ({ notebookType }: vscode.NotebookDocument) =>
  Object.values(notebookTypes).includes(notebookType);

export function activate(context: vscode.ExtensionContext) {
  const mistakes = new Mistakes();
  const graphics = new Graphics();
  const runner = new Runner(mistakes, graphics);
  const { registerCommand } = vscode.commands;
  const { workspace } = vscode;
  context.subscriptions.push(
    mistakes,
    graphics,
    workspace.registerNotebookSerializer(
      notebookTypes.c,
      new CloverSerializer("c"),
    ),
    workspace.registerNotebookSerializer(
      notebookTypes["c++"],
      new CloverSerializer("c++"),
    ),
    registerCommand("clover-notebook.newC", () => create("c")),
    registerCommand("clover-notebook.newCpp", () => create("c++")),
    registerCommand("clover-notebook.settings", () =>
      vscode.commands.executeCommand(
        "workbench.action.openSettings",
        "@ext:" + context.extension.id,
      ),
    ),
    registerCommand("clover-notebook.declarations", (cell) =>
      changeKind(cell, true),
    ),
    registerCommand("clover-notebook.statements", (cell) =>
      changeKind(cell, false),
    ),
    vscode.notebooks.registerNotebookCellStatusBarItemProvider(
      "*",
      declarationsLabel,
    ),
    workspace.onDidCloseNotebookDocument((notebook) => {
      if (!isOurs(notebook)) return;
      runner.restart(notebook);
      mistakes.clear(notebook);
    }),
  );

  // Nothing of a project runs, and no setting of it counts, before the user
  // trusts it. Then the compilers appear.
  let started = false;
  const start = () => {
    if (started) return;
    started = true;
    const kernels = new Kernels(context, runner);
    const ready = kernels.refresh();
    ready.catch((error) =>
      vscode.window.showErrorMessage(`Clover Notebook: ${error}`),
    );
    const live = new LiveMistakes(kernels, runner, mistakes);
    const chooseMode = async () => {
      const notebook = vscode.window.activeNotebookEditor?.notebook;
      if (!notebook || !isOurs(notebook)) return;
      const now = modeOf(notebook);
      const choices: (vscode.QuickPickItem & { mode: ExecutionMode })[] = [
        {
          mode: "free",
          label: "In any order",
          detail:
            "A cell goes on from what ran before it, like in other notebooks.",
        },
        {
          mode: "top-to-bottom",
          label: "From the top",
          detail: "Each run starts fresh and includes all cells above.",
        },
      ];
      const choice = await vscode.window.showQuickPick(
        choices.map((item) => ({
          ...item,
          description: item.mode === now ? "Now" : undefined,
        })),
        { title: "How cells run" },
      );
      if (!choice || choice.mode === now) return;
      const edit = new vscode.WorkspaceEdit();
      const metadata = notebook.metadata as NotebookMetadata;
      edit.set(notebook.uri, [
        vscode.NotebookEdit.updateNotebookMetadata({
          ...metadata,
          executionMode: choice.mode,
        }),
      ]);
      await workspace.applyEdit(edit);
      runner.restart(notebook);
    };
    context.subscriptions.push(
      kernels,
      live,
      watchFiles(),
      new Typing(kernels.builtIn, runner).register(),
      workspace.onDidChangeNotebookDocument((change) => {
        if (isOurs(change.notebook)) live.changed(change);
      }),
      workspace.onDidCloseNotebookDocument((notebook) => live.stop(notebook)),
      workspace.onDidOpenNotebookDocument(kernels.prefer),
      vscode.window.onDidChangeVisibleNotebookEditors(kernels.choose),
      workspace.onDidChangeConfiguration((change) => {
        if (change.affectsConfiguration("cloverNotebook.compilers"))
          void kernels.refresh();
      }),
      registerCommand("clover-notebook.restart", () => {
        const notebook = vscode.window.activeNotebookEditor?.notebook;
        if (!notebook || !isOurs(notebook)) return;
        runner.restart(notebook);
        vscode.window.setStatusBarMessage(
          "The notebook starts over with the next cell.",
          4000,
        );
      }),
      registerCommand("clover-notebook.executionMode", chooseMode),
      registerCommand("clover-notebook.runThrough", (cell) => {
        const target: vscode.NotebookCell | undefined = cell ?? selectedCell();
        const { notebook } = target ?? {};
        const controller = notebook && kernels.controllerOf(notebook);
        const engine = notebook && kernels.engineOf(notebook);
        if (!target || !notebook || !controller || !engine) return;
        return runner.execute(
          engine,
          controller,
          notebook,
          [target],
          "top-to-bottom",
        );
      }),
    );
  };
  if (workspace.isTrusted) start();
  else context.subscriptions.push(workspace.onDidGrantWorkspaceTrust(start));
}

async function create(language: "c" | "c++") {
  const cell = new vscode.NotebookCellData(
    vscode.NotebookCellKind.Code,
    "",
    languageId(language),
  );
  const notebook = await vscode.workspace.openNotebookDocument(
    notebookTypes[language],
    new vscode.NotebookData([cell]),
  );
  await vscode.window.showNotebookDocument(notebook);
  // So that the user can start typing.
  await vscode.commands.executeCommand("notebook.cell.edit");
}

function selectedCell() {
  const editor = vscode.window.activeNotebookEditor;
  return editor && isOurs(editor.notebook)
    ? editor.notebook.cellAt(editor.selection.start)
    : undefined;
}

async function changeKind(
  cell: vscode.NotebookCell | undefined,
  declarations: boolean,
) {
  const target = cell ?? selectedCell();
  if (!target) return;
  const { kind: _, ...rest } = target.metadata as CellMetadata;
  const edit = new vscode.WorkspaceEdit();
  edit.set(target.notebook.uri, [
    vscode.NotebookEdit.updateCellMetadata(target.index, {
      ...rest,
      ...(declarations && { kind: "declarations" }),
    }),
  ]);
  await vscode.workspace.applyEdit(edit);
}

/** Says below a cell that its code is outside of main. */
const declarationsLabel: vscode.NotebookCellStatusBarItemProvider = {
  provideCellStatusBarItems(cell) {
    if (!isOurs(cell.notebook) || cell.kind !== vscode.NotebookCellKind.Code)
      return;
    const isDeclarations =
      (cell.metadata as CellMetadata).kind === "declarations";
    const item = new vscode.NotebookCellStatusBarItem(
      isDeclarations
        ? "$(symbol-namespace) Declarations"
        : "$(code) Statements",
      vscode.NotebookCellStatusBarAlignment.Right,
    );
    item.tooltip = isDeclarations
      ? "Functions, types and macros for the whole notebook. Click to make it a cell of statements."
      : "Runs as part of main. Click to make it a cell for functions, types and macros.";
    item.command = {
      title: "",
      command: isDeclarations
        ? "clover-notebook.statements"
        : "clover-notebook.declarations",
      arguments: [cell],
    };
    return item;
  },
};
