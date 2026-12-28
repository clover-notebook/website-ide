import { posix } from "node:path";
import * as vscode from "vscode";
import type { HostFile } from "../../../src/host/protocol";

// What a notebook gets of a large project. The files nearest to it come first.
const mostFiles = 1500;
const largestFile = 4 * 1024 * 1024;
const mostBytes = 24 * 1024 * 1024;
const skipped =
  /(^|\/)(\.[^/]+|node_modules|build|cmake-build-[^/]*|out|dist|target|CMakeFiles)(\/|$)/;
const code = /\.(c|h|cc|cpp|cxx|hh|hpp|hxx|inl|ipp|tpp)$/i;

/** The folder of files that belong to a notebook, and their paths in it. */
export class Project {
  readonly root: vscode.Uri;
  // Outside of the folders that are open, only the files beside the notebook.
  // Its folder could be a whole disk.
  readonly pattern: vscode.RelativePattern;

  constructor(private readonly notebook: vscode.Uri) {
    const folder = vscode.workspace.getWorkspaceFolder(notebook);
    this.root = folder?.uri ?? vscode.Uri.joinPath(notebook, "..");
    this.pattern = new vscode.RelativePattern(this.root, folder ? "**/*" : "*");
  }

  pathOf(uri: vscode.Uri) {
    const start = this.root.path.replace(/\/$/, "") + "/";
    if (uri.scheme !== this.root.scheme || !uri.path.startsWith(start)) return;
    return uri.path.slice(start.length);
  }

  /** Refuses paths that leave the folder. */
  uriOf(path: string) {
    const clean = posix.normalize(path);
    if (clean.startsWith("../") || clean === ".." || posix.isAbsolute(clean))
      throw Error(`"${path}" is outside of the project.`);
    return vscode.Uri.joinPath(this.root, clean);
  }

  /** Whether the notebook gets this file. */
  includes(uri: vscode.Uri) {
    const path = this.pathOf(uri);
    return (
      path !== undefined &&
      !skipped.test(path) &&
      uri.toString() !== this.notebook.toString()
    );
  }

  /** Reads a file, with what is typed but not saved yet. */
  async read(uri: vscode.Uri): Promise<HostFile | undefined> {
    const path = this.pathOf(uri);
    if (path === undefined) return;
    const open = vscode.workspace.textDocuments.find(
      (document) =>
        document.isDirty && document.uri.toString() === uri.toString(),
    );
    if (open)
      return { path, base64: Buffer.from(open.getText()).toString("base64") };
    try {
      const { type, size } = await vscode.workspace.fs.stat(uri);
      if (!(type & vscode.FileType.File) || size > largestFile) return;
      const bytes = await vscode.workspace.fs.readFile(uri);
      return { path, base64: Buffer.from(bytes).toString("base64") };
    } catch {
      // It went away meanwhile.
      return;
    }
  }

  async readAll() {
    const found = (
      await vscode.workspace.findFiles(this.pattern, undefined, 20_000)
    ).filter((uri) => this.includes(uri));
    const folder = posix.dirname(this.pathOf(this.notebook) ?? "");
    const rank = (uri: vscode.Uri) => {
      const path = this.pathOf(uri)!;
      const steps = posix.relative(folder, path).split("/").length;
      return steps + (code.test(path) ? 0 : 100);
    };
    found.sort((a, b) => rank(a) - rank(b));
    const files: HostFile[] = [];
    let bytes = 0;
    for (let i = 0; i < found.length && files.length < mostFiles; i += 50) {
      const some = await Promise.all(
        found.slice(i, i + 50).map((uri) => this.read(uri)),
      );
      for (const file of some) {
        if (!file || bytes + file.base64.length > mostBytes) continue;
        bytes += file.base64.length;
        files.push(file);
      }
    }
    return files;
  }
}
