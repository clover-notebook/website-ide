import * as vscode from "vscode";

/** Keeps the settings of the notebook and the libraries that the user added, for
 * every project. */
export class Memory {
  constructor(private readonly context: vscode.ExtensionContext) {}

  settings(): unknown {
    return this.context.globalState.get("settings");
  }
  async keepSettings(settings: unknown) {
    await this.context.globalState.update("settings", settings);
  }

  // A library can have many files, which is too much for the state of VS Code.
  private get file() {
    return vscode.Uri.joinPath(this.context.globalStorageUri, "libraries.json");
  }
  async libraries(): Promise<unknown> {
    try {
      const bytes = await vscode.workspace.fs.readFile(this.file);
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return undefined;
    }
  }
  async keepLibraries(libraries: unknown) {
    await vscode.workspace.fs.createDirectory(this.context.globalStorageUri);
    await vscode.workspace.fs.writeFile(
      this.file,
      new TextEncoder().encode(JSON.stringify(libraries)),
    );
  }
}
