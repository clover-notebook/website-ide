import * as Y from "yjs";
import { lineChanges } from "../editor/lineChanges.ts";
import {
  cell as newCell,
  MAX_FILE,
  staleCell,
  unique,
  validFolder,
  validPath,
  type Cell,
  type Doc,
  type Workspace,
} from "../model.ts";
import type { TextFormat } from "../textFormat.ts";
import { closeTabs } from "../workspace.ts";
import { largestShared, mostSharedFiles } from "./limits.ts";
import type { Place } from "./messages.ts";

// The files of a workspace in a form that several people can change at the same
// time (Yjs). The workspace itself stays what the app works with: each change of
// it is copied here at once, and changes of others are copied back.
//
//   files    id -> { name, text | bytes | cells, format, mode, language }
//   cells    id -> { kind, place, text }     sorted by place
//   folders  path -> true
//   about    program, name
//
// Outputs, open tabs and breakpoints belong to one person and are not in here.
// The other side can send anything, so reading checks everything and leaves out
// what is no valid file.
//
// The desktop app has to use the same names to join.

type YFile = Y.Map<unknown>;
/** Changes of one text, as an editor takes them. */
export type TextChange = { from: number; to: number; insert: string };
export type Received = {
  workspace: Workspace;
  // By the id of a file or cell.
  texts: Map<string, TextChange[]>;
  // Whether anything a program is made of is different.
  changed: boolean;
};

const mostCells = 200;
const kinds = ["code", "markdown", "declarations"];

export class SharedFiles {
  readonly doc: Y.Doc;
  // What others changed since the last `receive`.
  private dirty = new Set<string>();
  private texts = new Map<string, TextChange[]>();
  private otherwise = false;

  constructor(doc = new Y.Doc()) {
    this.doc = doc;
    this.files.observeDeep((events, transaction) => {
      if (transaction.local) return;
      for (const event of events) this.note(event);
    });
    for (const map of [this.folders, this.about])
      map.observe((_, transaction) => {
        if (!transaction.local) this.otherwise = true;
      });
  }
  private get files() {
    return this.doc.getMap<unknown>("files");
  }
  private get folders() {
    return this.doc.getMap<unknown>("folders");
  }
  private get about() {
    return this.doc.getMap<unknown>("about");
  }

  /** What the host calls the workspace. Everyone keeps a name of their own. */
  get name() {
    const name = this.about.get("name");
    return typeof name === "string" ? name.trim() : "";
  }

  private note(event: Y.YEvent<Y.AbstractType<unknown>>) {
    const [file, , cell] = event.path as string[];
    if (file === undefined) {
      for (const id of event.keys.keys()) this.dirty.add(id);
      return;
    }
    this.dirty.add(file);
    if (!(event instanceof Y.YTextEvent)) return;
    const changes: TextChange[] = [];
    let at = 0;
    for (const part of event.delta) {
      if (part.retain) at += part.retain;
      else if (part.delete) {
        changes.push({ from: at, to: at + part.delete, insert: "" });
        at += part.delete;
      } else if (typeof part.insert === "string")
        changes.push({ from: at, to: at, insert: part.insert });
    }
    this.texts.set(cell ?? file, changes);
  }

  /** Copies what a change of the workspace did. */
  send(before: Workspace, after: Workspace) {
    if (before === after) return;
    this.doc.transact(() => {
      if (before.files !== after.files) {
        const old = new Map(before.files.map((doc) => [doc.id, doc]));
        for (const doc of after.files) {
          const known = old.get(doc.id);
          old.delete(doc.id);
          if (known !== doc) this.sendFile(doc, known);
        }
        for (const id of old.keys()) this.files.delete(id);
      }
      if (before.folders !== after.folders) {
        const wanted = new Set(after.folders);
        for (const path of before.folders ?? [])
          if (!wanted.has(path)) this.folders.delete(path);
        for (const path of wanted)
          if (!this.folders.has(path)) this.folders.set(path, true);
      }
      if (before.program !== after.program)
        put(this.about, "program", after.program);
      if (before.name !== after.name) put(this.about, "name", after.name);
    });
  }

  private sendFile(doc: Doc, before?: Doc) {
    let file = this.files.get(doc.id);
    if (!(file instanceof Y.Map)) {
      file = new Y.Map();
      this.files.set(doc.id, file);
      before = undefined;
    }
    const target = file as YFile;
    if (before?.name !== doc.name) target.set("name", doc.name);
    if (before?.bytes !== doc.bytes)
      put(target, "bytes", doc.bytes && Uint8Array.from(doc.bytes));
    if (JSON.stringify(before?.format) !== JSON.stringify(doc.format))
      put(target, "format", doc.format && { ...doc.format });
    if (before?.executionMode !== doc.executionMode)
      put(target, "mode", doc.executionMode);
    if (before?.language !== doc.language)
      put(target, "language", doc.language);
    if (doc.cells) {
      if (before?.cells !== doc.cells) this.sendCells(target, doc, before);
    } else if (!doc.bytes) writeText(target, doc.source);
    if (!doc.cells && target.has("cells")) target.delete("cells");
    if ((doc.cells || doc.bytes) && target.has("text")) target.delete("text");
  }

  private sendCells(file: YFile, doc: Doc, before?: Doc) {
    let cells = file.get("cells") as YFile;
    if (!(cells instanceof Y.Map)) {
      cells = new Y.Map();
      file.set("cells", cells);
    }
    const old = new Map(before?.cells?.map((cell) => [cell.id, cell]));
    for (const cell of doc.cells!) {
      const known = old.get(cell.id);
      old.delete(cell.id);
      let entry = cells.get(cell.id) as YFile;
      if (!(entry instanceof Y.Map)) {
        entry = new Y.Map();
        cells.set(cell.id, entry);
      }
      if (entry.get("kind") !== cell.kind) entry.set("kind", cell.kind);
      if (known?.source !== cell.source || !entry.has("text"))
        writeText(entry, cell.source);
    }
    for (const id of old.keys()) cells.delete(id);
    arrange(doc.cells!.map((cell) => cells.get(cell.id) as YFile));
  }

  /** The workspace with what others changed since the last time. */
  receive(current: Workspace): Received {
    const { dirty, texts } = this;
    const changed = dirty.size > 0 || this.otherwise;
    this.dirty = new Set();
    this.texts = new Map();
    this.otherwise = false;
    if (!changed) return { workspace: current, texts, changed };
    let workspace = current;
    if (dirty.size) {
      const known = new Set(current.files.map(({ id }) => id));
      const gone: Doc[] = [];
      const files = current.files.flatMap((doc) => {
        if (!dirty.has(doc.id)) return doc;
        const next = this.read(doc.id, doc);
        if (!next) gone.push(doc);
        return next ?? [];
      });
      for (const id of dirty) {
        const added = known.has(id) ? undefined : this.read(id);
        if (added && files.length < mostSharedFiles) files.push(added);
      }
      if (gone.length) workspace = closeTabs(workspace, gone);
      workspace = { ...workspace, files };
    }
    const folders = [...this.folders.keys()].filter(validFolder);
    const program = this.about.get("program");
    workspace = {
      ...workspace,
      folders: folders.length ? folders : undefined,
      program: typeof program === "string" ? program : undefined,
    };
    return { workspace, texts, changed };
  }

  /** The same when `current` may have nothing to do with these files. */
  receiveAll(current: Workspace): Received {
    for (const id of this.files.keys()) this.dirty.add(id);
    for (const { id } of current.files) this.dirty.add(id);
    this.otherwise = true;
    return this.receive(current);
  }

  private read(id: string, before?: Doc): Doc | undefined {
    const file = this.files.get(id);
    if (!(file instanceof Y.Map) || !isId(id)) return;
    const name = file.get("name");
    if (typeof name !== "string" || !validPath(name)) return;
    const base = { id, name, format: readFormat(file.get("format")) };
    if (!base.format) delete base.format;
    const cells = file.get("cells");
    if (cells instanceof Y.Map) {
      const language = file.get("language");
      return {
        ...base,
        source: "",
        cells: readCells(id, cells, before?.cells),
        executionMode:
          file.get("mode") === "top-to-bottom" ? "top-to-bottom" : "free",
        ...((language === "c" || language === "c++") && { language }),
      };
    }
    const bytes = file.get("bytes");
    if (bytes instanceof Uint8Array)
      return bytes.length > largestShared
        ? undefined
        : { ...base, source: "", bytes: Uint8Array.from(bytes) };
    const source = readText(file.get("text"));
    return source === undefined ? undefined : { ...base, source };
  }

  /**
   * Two people can give two files the same name at the same moment, which no
   * workspace may have. Only the host settles it, so that it happens once.
   */
  settle(workspace: Workspace): Workspace {
    const taken = new Set<string>();
    const kept: Doc[] = [];
    const twice: Doc[] = [];
    for (const doc of workspace.files) {
      const name = doc.name.toLowerCase();
      (taken.has(name) ? twice : kept).push(doc);
      taken.add(name);
    }
    if (!twice.length) return workspace;
    for (const doc of twice)
      kept.push({ ...doc, name: unique(doc.name, kept, workspace.folders) });
    return { ...workspace, files: kept };
  }

  private text({ file, cell }: Place): Y.Text | undefined {
    const entry = this.files.get(file);
    if (!(entry instanceof Y.Map)) return;
    if (cell === undefined) return asText(entry.get("text"));
    const cells = entry.get("cells");
    const inside = cells instanceof Y.Map ? cells.get(cell) : undefined;
    return inside instanceof Y.Map ? asText(inside.get("text")) : undefined;
  }
  /** Describes a selection so that it stays right while others write. */
  place(where: Place, anchor: number, head: number): Place {
    const text = this.text(where);
    if (!text || Math.max(anchor, head) > text.length) return where;
    const position = (index: number) =>
      Y.relativePositionToJSON(
        Y.createRelativePositionFromTypeIndex(text, index),
      );
    return { ...where, anchor: position(anchor), head: position(head) };
  }
  /** Where that is now, if it is anywhere. */
  find(place: Place): { anchor: number; head: number } | undefined {
    const text = this.text(place);
    if (!text) return;
    const index = (position: unknown) => {
      const found = Y.createAbsolutePositionFromRelativePosition(
        Y.createRelativePositionFromJSON(position),
        this.doc,
      );
      return found?.type === text
        ? Math.min(found.index, text.length)
        : undefined;
    };
    try {
      const head = index(place.head);
      if (head === undefined) return;
      return { anchor: index(place.anchor) ?? head, head };
    } catch {
      // Someone sent something else.
      return;
    }
  }
}

// Some parts of the app keep things in plain objects by these ids.
const isId = (id: string) =>
  id.length > 0 && id.length <= 100 && !(id in Object.prototype);

function put(map: Y.Map<unknown>, key: string, value: unknown) {
  if (value !== undefined) map.set(key, value);
  else if (map.has(key)) map.delete(key);
}

const asText = (value: unknown) =>
  value instanceof Y.Text ? value : undefined;
/** Undefined for what is no plain text of a normal size. */
function readText(value: unknown) {
  const text = asText(value);
  if (!text || text.length > 2 * MAX_FILE) return;
  const source = text.toString();
  // Something else than letters, or another line ending, would shift positions.
  return source.length === text.length && !source.includes("\r")
    ? source
    : undefined;
}

// Editors turn every line ending into "\n". Cells can come with others.
const editorText = (text: string) => text.replace(/\r\n?/g, "\n");

function writeText(owner: YFile, written: string) {
  const source = editorText(written);
  const text = asText(owner.get("text"));
  if (!text) return void owner.set("text", new Y.Text(source));
  const before = text.toString();
  if (before === source) return;
  if (before.length !== text.length)
    return void owner.set("text", new Y.Text(source));
  // From the end, so that earlier positions stay right.
  for (const { from, to, insert } of lineChanges(before, source).reverse()) {
    if (to > from) text.delete(from, to - from);
    if (insert) text.insert(from, insert);
  }
}

function readFormat(value: unknown): TextFormat | undefined {
  if (!value || typeof value !== "object") return;
  const { bom, eol, encoding, original } = value as Record<string, unknown>;
  const format: TextFormat = {};
  if (bom === true) format.bom = true;
  if (eol === "\r\n") format.eol = eol;
  if (encoding === "windows-1252") format.encoding = encoding;
  if (typeof original === "string") format.original = original;
  return Object.keys(format).length ? format : undefined;
}

const placeOf = (entry: YFile) => {
  const place = entry.get("place");
  return typeof place === "number" && Number.isFinite(place)
    ? place
    : undefined;
};
// Gives the cells places in this order and changes as few as possible, so that
// moving one cell and adding another at the same time both count.
function arrange(entries: YFile[]) {
  const places = entries.map(placeOf);
  const stay = rising(places);
  const next = (i: number) => {
    for (; i < entries.length; i++) if (stay.has(i)) return places[i]!;
    return undefined;
  };
  let before: number | undefined;
  for (let i = 0; i < entries.length; i++) {
    if (!stay.has(i)) {
      const after = next(i + 1);
      const place =
        before === undefined
          ? (after ?? 1) - 1
          : after === undefined
            ? before + 1
            : (before + after) / 2;
      // After about fifty times at the same spot, no number is left between.
      if (place === before || place === after)
        return entries.forEach((entry, i) => entry.set("place", i));
      places[i] = place;
      entries[i].set("place", place);
    }
    before = places[i];
  }
}
/** The longest part that is in order already. */
function rising(places: (number | undefined)[]) {
  const best: number[] = [];
  const from: number[] = [];
  let last = -1;
  places.forEach((place, i) => {
    best[i] = 0;
    from[i] = -1;
    if (place === undefined) return;
    best[i] = 1;
    for (let j = 0; j < i; j++)
      if (best[j] && places[j]! < place && best[j] + 1 > best[i]) {
        best[i] = best[j] + 1;
        from[i] = j;
      }
    if (last < 0 || best[i] > best[last]) last = i;
  });
  const stay = new Set<number>();
  for (; last >= 0; last = from[last]) stay.add(last);
  return stay;
}

function readCells(
  file: string,
  entries: Y.Map<unknown>,
  before: Cell[] = [],
): Cell[] {
  const known = new Map(before.map((cell) => [cell.id, cell]));
  const cells: { place: number; cell: Cell }[] = [];
  for (const [id, entry] of entries) {
    if (!(entry instanceof Y.Map) || !isId(id)) continue;
    const kind = entry.get("kind") as Cell["kind"];
    const source = readText(entry.get("text"));
    if (!kinds.includes(kind) || source === undefined) continue;
    const old = known.get(id);
    const cell =
      old?.kind === kind && editorText(old.source) === source
        ? old
        : staleCell({ ...old, id, kind, source });
    cells.push({ place: placeOf(entry) ?? 0, cell });
  }
  cells.sort((a, b) => a.place - b.place || (a.cell.id < b.cell.id ? -1 : 1));
  // A notebook always has a cell. The same one for everybody, if two people
  // deleted the last ones.
  return cells.length
    ? cells.slice(0, mostCells).map(({ cell }) => cell)
    : [{ ...newCell(), id: file + "-first" }];
}
