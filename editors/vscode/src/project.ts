import { homedir } from "node:os";
import { posix } from "node:path";
import * as vscode from "vscode";
import { docFromBytes } from "../../../src/contents";
import type { Doc } from "../../../src/model";
import { isHeader } from "../../../src/language";
import { setsOptions } from "../../../src/project/projectOptions";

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

  // Whether there are any files: a new notebook without a folder has none.
  private readonly empty: boolean;

  constructor(private readonly notebook: vscode.Uri) {
    const isNew = notebook.scheme === "untitled";
    const folder =
      vscode.workspace.getWorkspaceFolder(notebook) ??
      (isNew ? vscode.workspace.workspaceFolders?.[0] : undefined);
    this.empty = isNew && !folder;
    this.root =
      folder?.uri ??
      (isNew
        ? vscode.Uri.file(homedir())
        : vscode.Uri.joinPath(notebook, ".."));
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
  private async read(uri: vscode.Uri): Promise<Doc | undefined> {
    const path = this.pathOf(uri);
    if (path === undefined) return;
    const open = vscode.workspace.textDocuments.find(
      (document) =>
        document.isDirty && document.uri.toString() === uri.toString(),
    );
    if (open)
      return docFromBytes(path, new TextEncoder().encode(open.getText()));
    try {
      const { type, size } = await vscode.workspace.fs.stat(uri);
      if (!(type & vscode.FileType.File) || size > largestFile) return;
      return docFromBytes(path, await vscode.workspace.fs.readFile(uri));
    } catch {
      // It went away meanwhile, or is a notebook with mistakes in it.
      return;
    }
  }

  private async find() {
    if (this.empty) return [];
    return (
      await vscode.workspace.findFiles(this.pattern, undefined, 20_000)
    ).filter((uri) => this.includes(uri));
  }

  /** Everything that a program in the built-in compiler can reach. */
  async readAll() {
    const found = await this.find();
    const folder = posix.dirname(this.pathOf(this.notebook) ?? "");
    const rank = (uri: vscode.Uri) => {
      const path = this.pathOf(uri)!;
      const steps = posix.relative(folder, path).split("/").length;
      return steps + (code.test(path) ? 0 : 100);
    };
    found.sort((a, b) => rank(a) - rank(b));
    const files: Doc[] = [];
    let bytes = 0;
    for (let i = 0; i < found.length && files.length < mostFiles; i += 50) {
      const some = await Promise.all(
        found.slice(i, i + 50).map((uri) => this.read(uri)),
      );
      for (const file of some) {
        const size = file?.bytes?.length ?? file?.source.length ?? 0;
        if (!file || bytes + size > mostBytes) continue;
        bytes += size;
        files.push(file);
      }
    }
    return files;
  }

  /** The names of all files. Only headers, unless they are left out, and what
   * says how to build are read. */
  async readOptions(headers = false): Promise<Doc[]> {
    const files = await Promise.all(
      (await this.find()).map(async (uri) => {
        const name = this.pathOf(uri)!;
        return setsOptions(name) || (headers && isHeader(name))
          ? this.read(uri)
          : { id: name, name, source: "" };
      }),
    );
    return files.filter((file) => file !== undefined);
  }

  /** The same with headers, kept until something changes. Every key press can
   * ask for them. */
  readHeaders() {
    if (this.empty) return Promise.resolve([]);
    const key = this.root.toString() + this.pattern.pattern;
    const known = kept.get(key);
    // Nothing watches files outside of the folders that are open.
    const lasts = this.pattern.pattern === "*" ? 3000 : Infinity;
    if (known && Date.now() - known.since < lasts) return known.files;
    const files = this.readOptions(true);
    kept.set(key, { files, since: Date.now() });
    files.catch(() => kept.delete(key));
    return files;
  }
}

const kept = new Map<string, { files: Promise<Doc[]>; since: number }>();
/** Notices when files change. */
export function watchFiles() {
  const watcher = vscode.workspace.createFileSystemWatcher("**/*");
  const changed = ({ path }: vscode.Uri) => {
    if (kept.size && !path.includes("/.git/")) kept.clear();
  };
  return vscode.Disposable.from(
    watcher,
    watcher.onDidChange(changed),
    watcher.onDidCreate(changed),
    watcher.onDidDelete(changed),
    vscode.workspace.onDidChangeTextDocument(({ document }) => {
      if (document.uri.scheme !== "vscode-notebook-cell") changed(document.uri);
    }),
  );
}
