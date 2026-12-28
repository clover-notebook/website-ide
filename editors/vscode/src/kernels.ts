import * as vscode from "vscode";
import type { Language } from "../../../src/language";
import { findCompilers } from "../../cells/find";
import { BuiltInEngine } from "./builtInEngine";
import type { Engine } from "./engine";
import { languageId } from "./format";
import { InstalledEngine } from "./installedEngine";
import type { Runner } from "./runner";

export const notebookTypes: Record<Language, string> = {
  c: "clover-c",
  "c++": "clover-cpp",
};

/** One entry in VS Code's list of kernels for each compiler. */
export class Kernels {
  private readonly controllers = new Map<string, vscode.NotebookController>();
  private readonly engines = new Map<string, Engine>();
  // Which one each notebook uses.
  private readonly chosen = new Map<string, string>();
  readonly builtIn: BuiltInEngine;

  constructor(
    private readonly context: vscode.ExtensionContext,
    private readonly runner: Runner,
  ) {
    this.builtIn = new BuiltInEngine(context.extensionPath);
  }

  engineOf(notebook: vscode.NotebookDocument) {
    return this.engines.get(this.chosen.get(notebook.uri.toString()) ?? "");
  }

  /** Looks for compilers again, for example after a change of the settings. */
  async refresh() {
    const added = vscode.workspace
      .getConfiguration("clover-notebook")
      .get<string[]>("compilers", []);
    const compilers = await findCompilers(added);
    const wanted = new Set<string>();
    const add = (
      language: Language,
      id: string,
      label: string,
      make: () => Engine,
      about: { description?: string; detail?: string },
    ) => {
      const key = `clover-notebook.${languageId(language)}.${id}`;
      wanted.add(key);
      if (this.controllers.has(key)) return;
      const engine = make();
      this.engines.set(key, engine);
      const controller = vscode.notebooks.createNotebookController(
        key,
        notebookTypes[language],
        label,
      );
      controller.supportedLanguages = ["c", "cpp"];
      controller.supportsExecutionOrder = true;
      controller.description = about.description;
      controller.detail = about.detail;
      controller.executeHandler = (cells, notebook) =>
        this.runner.execute(engine, controller, notebook, cells);
      controller.interruptHandler = (notebook) =>
        this.runner.interrupt(notebook);
      controller.onDidChangeSelectedNotebooks(({ notebook, selected }) => {
        const uri = notebook.uri.toString();
        if (selected) this.chosen.set(uri, key);
        else if (this.chosen.get(uri) === key) this.chosen.delete(uri);
      });
      this.controllers.set(key, controller);
    };
    for (const compiler of compilers)
      for (const language of ["c", "c++"] as const) {
        // A .ccnb file can be in C++ too, so it only needs one of the two.
        const path = language === "c" ? compiler.c : compiler.cpp;
        if (path)
          add(
            language,
            compiler.name.toLowerCase().replaceAll(/[^\w.]+/g, "-"),
            compiler.name,
            () =>
              new InstalledEngine(compiler, this.context.asAbsolutePath("own")),
            { description: path },
          );
      }
    for (const language of ["c", "c++"] as const)
      add(language, "built-in", "Built-in Clang", () => this.builtIn, {
        description: "Nothing to install",
        detail:
          "Comes with the extension. Programs run as WebAssembly, apart from the rest of the computer.",
      });
    for (const [key, controller] of this.controllers)
      if (!wanted.has(key)) {
        controller.dispose();
        this.controllers.delete(key);
        this.engines.get(key)?.dispose();
        this.engines.delete(key);
      }
    // The first one of the computer is there already when a notebook opens.
    const first = new Set<string>();
    this.preferred = new Map(
      [...this.controllers]
        .filter(([, { notebookType }]) => {
          const isFirst = !first.has(notebookType);
          first.add(notebookType);
          return isFirst;
        })
        .map(([, controller]) => [controller.notebookType, controller]),
    );
    vscode.workspace.notebookDocuments.forEach(this.prefer);
    await this.choose();
  }
  private preferred = new Map<string, vscode.NotebookController>();
  prefer = (notebook: vscode.NotebookDocument) => {
    this.preferred
      .get(notebook.notebookType)
      ?.updateNotebookAffinity(
        notebook,
        vscode.NotebookControllerAffinity.Preferred,
      );
  };

  /** Gives the notebooks on show a compiler, so that Run works at once. VS Code
   * remembers what the user chose, and tells it when the notebook opens. */
  choose = async () => {
    for (const editor of vscode.window.visibleNotebookEditors) {
      const { notebook } = editor;
      const uri = notebook.uri.toString();
      const controller = this.preferred.get(notebook.notebookType);
      if (!controller || this.chosen.has(uri) || this.asked.has(uri)) continue;
      this.asked.add(uri);
      await vscode.commands.executeCommand("notebook.selectKernel", {
        notebookEditor: editor,
        id: controller.id,
        extension: this.context.extension.id,
      });
    }
  };
  private readonly asked = new Set<string>();

  controllerOf(notebook: vscode.NotebookDocument) {
    return (
      this.controllers.get(this.chosen.get(notebook.uri.toString()) ?? "") ??
      this.preferred.get(notebook.notebookType)
    );
  }

  dispose() {
    for (const controller of this.controllers.values()) controller.dispose();
    for (const engine of new Set(this.engines.values())) engine.dispose();
  }
}
