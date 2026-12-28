import { randomBytes } from "node:crypto";
import { posix } from "node:path";
import * as vscode from "vscode";
import type { FromHost, ToHost } from "../../../src/host/protocol";
import { Project } from "./files";
import type { Memory } from "./memory";
import type { Server } from "./server";
import { smallestChange } from "./smallestChange";

// VS Code waits at most 1.75 s for what happens before a save.
const longestFlush = 1200;
const filePause = 250;

// Clover and the page use "\n", also for files that have "\r\n".
const plain = (text: string) => text.replaceAll("\r\n", "\n");
const scheme = () =>
  [
    vscode.ColorThemeKind.Light,
    vscode.ColorThemeKind.HighContrastLight,
  ].includes(vscode.window.activeColorTheme.kind)
    ? "light"
    : "dark";

/**
 * Shows a notebook with Clover's own page. VS Code owns the file as text, so
 * saving, undoing, backups, Git and comparing work as for any other file.
 */
export class NotebookEditors implements vscode.CustomTextEditorProvider {
  static readonly type = "clover-notebook.notebook";
  private active?: Shown;

  constructor(
    private readonly server: Promise<Server>,
    private readonly memory: Memory,
  ) {}

  send(message: FromHost) {
    this.active?.send(message);
  }

  async resolveCustomTextEditor(
    document: vscode.TextDocument,
    panel: vscode.WebviewPanel,
  ) {
    const shown = new Shown(document, panel, await this.server, this.memory);
    const follow = () => {
      if (panel.active) this.active = shown;
      else if (this.active === shown) this.active = undefined;
    };
    follow();
    panel.onDidChangeViewState(follow);
    panel.onDidDispose(() => {
      if (this.active === shown) this.active = undefined;
    });
  }
}

class Shown {
  private readonly project: Project;
  // What the page has.
  private text: string;
  private edits: Promise<unknown> = Promise.resolve();
  private flushes = new Map<number, (text?: string) => void>();
  private lastFlush = 0;
  private started = false;
  private readonly changed = new Map<string, vscode.Uri>();
  private timer?: NodeJS.Timeout;

  constructor(
    private readonly document: vscode.TextDocument,
    private readonly panel: vscode.WebviewPanel,
    private readonly server: Server,
    private readonly memory: Memory,
  ) {
    this.project = new Project(document.uri);
    this.text = plain(document.getText());
    const watcher = vscode.workspace.createFileSystemWatcher(
      this.project.pattern,
    );
    const { workspace } = vscode;
    const listeners = [
      watcher,
      watcher.onDidChange((uri) => this.fileChanged(uri)),
      watcher.onDidCreate((uri) => this.fileChanged(uri)),
      watcher.onDidDelete((uri) => this.fileChanged(uri)),
      workspace.onDidChangeTextDocument(({ document }) => {
        if (document === this.document) this.documentChanged();
        else this.fileChanged(document.uri);
      }),
      workspace.onWillSaveTextDocument((event) => {
        if (event.document === this.document)
          event.waitUntil(this.beforeSave());
      }),
      workspace.onDidGrantWorkspaceTrust(() => this.send({ type: "trusted" })),
      vscode.window.onDidChangeActiveColorTheme(() =>
        this.send({ type: "scheme", scheme: scheme() }),
      ),
      panel.webview.onDidReceiveMessage((message: ToHost) =>
        this.receive(message).catch((error: unknown) =>
          vscode.window.showErrorMessage(
            `Clover Notebook: ${error instanceof Error ? error.message : error}`,
          ),
        ),
      ),
    ];
    panel.onDidDispose(() => {
      clearTimeout(this.timer);
      for (const listener of listeners) listener.dispose();
    });
    panel.webview.options = { enableScripts: true };
    this.load();
  }

  private load() {
    this.started = false;
    this.panel.webview.html = page(this.server);
  }

  send(message: FromHost) {
    void this.panel.webview.postMessage(message);
  }

  private async receive(message: ToHost) {
    switch (message.type) {
      case "ready":
        return this.open();
      case "edit":
        return this.edit(message.text);
      case "flushed": {
        this.flushes.get(message.id)?.(message.text);
        this.flushes.delete(message.id);
        return;
      }
      case "save":
        await this.edits;
        return void (await this.document.save());
      case "close":
        await this.edits;
        return void vscode.commands.executeCommand(
          "workbench.action.closeActiveEditor",
        );
      case "settings":
        return this.memory.keepSettings(message.settings);
      case "libraries":
        return this.memory.keepLibraries(message.libraries);
      case "show":
        return this.show(message);
      case "write":
        return this.write(message);
      case "rename":
        return this.rename(message.to);
      case "download":
        return this.download(message);
      case "browse": {
        const uri = vscode.Uri.parse(message.url, true);
        if (["http", "https"].includes(uri.scheme))
          await vscode.env.openExternal(uri);
      }
    }
  }

  private async open() {
    const files = await this.project.readAll();
    const [settings, libraries] = [
      this.memory.settings(),
      await this.memory.libraries(),
    ];
    this.text = plain(this.document.getText());
    this.started = true;
    this.send({
      type: "open",
      path: this.project.pathOf(this.document.uri) ?? "notebook.ccnb",
      text: this.text,
      files,
      scheme: scheme(),
      settings,
      libraries,
      untrusted: !vscode.workspace.isTrusted,
    });
  }

  // Edits follow each other, because each one is based on the text before it.
  private edit(text: string) {
    const next = this.edits.then(async () => {
      this.text = text;
      const change = this.changeTo(text);
      if (!change) return;
      const edit = new vscode.WorkspaceEdit();
      edit.replace(this.document.uri, change.range, change.newText);
      if (!(await vscode.workspace.applyEdit(edit)))
        throw Error("The notebook could not be changed. Is it read-only?");
    });
    this.edits = next.catch(() => {});
    return next;
  }

  private changeTo(text: string) {
    const change = smallestChange(this.document.getText(), text);
    if (!change) return;
    return vscode.TextEdit.replace(
      new vscode.Range(
        this.document.positionAt(change.from),
        this.document.positionAt(change.to),
      ),
      change.text,
    );
  }

  private documentChanged() {
    const text = plain(this.document.getText());
    if (!this.started || text === this.text) return;
    this.text = text;
    this.send({ type: "text", text });
  }

  // The page sends what was typed after a short pause, which a save may not
  // wait for.
  private async beforeSave(): Promise<vscode.TextEdit[]> {
    if (!this.started) return [];
    const id = ++this.lastFlush;
    const text = await new Promise<string | undefined>((resolve) => {
      this.flushes.set(id, resolve);
      setTimeout(() => {
        this.flushes.delete(id);
        resolve(undefined);
      }, longestFlush);
      this.send({ type: "flush", id });
    });
    await this.edits;
    if (text === undefined) return [];
    this.text = text;
    const change = this.changeTo(text);
    return change ? [change] : [];
  }

  private fileChanged(uri: vscode.Uri) {
    if (!this.started || !this.project.includes(uri)) return;
    this.changed.set(uri.toString(), uri);
    clearTimeout(this.timer);
    this.timer = setTimeout(async () => {
      const uris = [...this.changed.values()];
      this.changed.clear();
      const files = await Promise.all(
        uris.map((uri) => this.project.read(uri)),
      );
      this.send({
        type: "files",
        changed: files.flatMap((file) => file ?? []),
        removed: uris.flatMap((uri, i) =>
          files[i] ? [] : (this.project.pathOf(uri) ?? []),
        ),
      });
    }, filePause);
  }

  private async show({ path, line, column }: ToHost & { type: "show" }) {
    const at = new vscode.Position((line ?? 1) - 1, (column ?? 1) - 1);
    await vscode.commands.executeCommand(
      "vscode.open",
      this.project.uriOf(path),
      line ? { selection: new vscode.Range(at, at) } : undefined,
    );
  }

  private async write({
    path,
    base64,
    created,
    show,
  }: ToHost & { type: "write" }) {
    const uri = created ? await this.freeUri(path) : this.project.uriOf(path);
    const bytes = Buffer.from(base64, "base64");
    const open = vscode.workspace.textDocuments.find(
      (document) => document.uri.toString() === uri.toString(),
    );
    if (open) {
      // Keeps what is typed there but not saved in its Undo.
      const edit = new vscode.WorkspaceEdit();
      const end = open.positionAt(open.getText().length);
      edit.replace(
        uri,
        new vscode.Range(0, 0, end.line, end.character),
        bytes.toString(),
      );
      await vscode.workspace.applyEdit(edit);
    } else await vscode.workspace.fs.writeFile(uri, bytes);
    if (show) await vscode.commands.executeCommand("vscode.open", uri);
  }

  // The page does not know every file of a large project.
  private async freeUri(path: string) {
    const { dir, name, ext } = posix.parse(path);
    for (let i = 1; ; i++) {
      const uri = this.project.uriOf(
        posix.join(dir, name + (i > 1 ? `-${i}` : "") + ext),
      );
      if (!(await exists(uri))) return uri;
    }
  }

  private async rename(to: string) {
    await this.edits;
    const uri = this.project.uriOf(to);
    const edit = new vscode.WorkspaceEdit();
    edit.renameFile(this.document.uri, uri);
    if (!(await exists(uri)) && (await vscode.workspace.applyEdit(edit)))
      return;
    // Shows the notebook under the name that it still has.
    this.load();
    throw Error(`The notebook could not be renamed to ${posix.basename(to)}.`);
  }

  private async download({ name, base64 }: ToHost & { type: "download" }) {
    const uri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.joinPath(this.document.uri, "..", name),
    });
    if (uri)
      await vscode.workspace.fs.writeFile(uri, Buffer.from(base64, "base64"));
  }
}

const exists = (uri: vscode.Uri) =>
  vscode.workspace.fs.stat(uri).then(
    () => true,
    () => false,
  );

// The page inside has an address of its own. This one passes messages on.
function page({ origin, page }: Server) {
  const nonce = randomBytes(16).toString("hex");
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; frame-src ${origin}; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}'">
<style nonce="${nonce}">
html, body { height: 100%; margin: 0; padding: 0; overflow: hidden }
iframe { display: block; width: 100%; height: 100%; border: 0 }
</style>
</head>
<body>
<iframe title="Clover Notebook" src="${page}?host=vscode" allow="clipboard-read; clipboard-write; autoplay; fullscreen"></iframe>
<script nonce="${nonce}">
const editor = acquireVsCodeApi();
const frame = document.querySelector("iframe");
addEventListener("message", ({ source, origin, data }) => {
  if (source !== frame.contentWindow)
    return frame.contentWindow.postMessage({ clover: data }, "${origin}");
  const message = data?.clover;
  if (origin !== "${origin}" || !message) return;
  // VS Code listens for shortcuts here.
  if (message.type === "key")
    window.dispatchEvent(new KeyboardEvent("keydown", { ...message, bubbles: true }));
  else editor.postMessage(message);
});
addEventListener("focus", () => frame.focus());
</script>
</body>
</html>`;
}
