import { docFromBytes, fileBytes } from "../contents.ts";
import { matchItems } from "../matchItems.ts";
import {
  newDoc,
  validPath,
  type Cell,
  type Doc,
  type Workspace,
} from "../model.ts";
import { basename } from "../paths.ts";
import { toBase64 } from "../runtime/encodeMedia.ts";
import { sameBytes } from "../sync/content.ts";
import type { HostFile, ToHost } from "./protocol.ts";

export const fromBase64 = (text: string) =>
  Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));

function readFile({ path, base64 }: HostFile): Doc[] {
  // Clover can't have some names that a disk can. A program that needs such a
  // file says so when it runs.
  return validPath(path) ? [docFromBytes(path, fromBase64(base64))] : [];
}

// An empty file, as another editor makes it, is an empty notebook.
const readNotebook = (name: string, text: string) =>
  text.trim()
    ? docFromBytes(name, new TextEncoder().encode(text))
    : newDoc(name);

/** The project of a notebook that another editor opened. */
export function hostWorkspace(
  path: string,
  text: string,
  files: HostFile[],
): Workspace {
  const name = validPath(path) ? path : "notebook" + /\.\w+$/.exec(path)![0];
  const notebook = readNotebook(name, text);
  return {
    name: basename(name),
    files: [
      notebook,
      ...files.filter((f) => f.path !== name).flatMap(readFile),
    ],
    tabs: [notebook.id],
    active: notebook.id,
  };
}

/**
 * The notebook with the text that it has in the other editor now. Cells that
 * stayed the same keep their id, and with it their editor and their session.
 */
export function withText(doc: Doc, text: string): Doc {
  const next = readNotebook(doc.name, text);
  if (!next.cells || !doc.cells) return { ...next, id: doc.id };
  return {
    ...doc,
    executionMode: next.executionMode,
    language: next.language,
    cells: sameCells(doc.cells, next.cells),
  };
}

function sameCells(old: Cell[], cells: Cell[]): Cell[] {
  const key = ({ kind, source }: Cell) => kind + "\n" + source;
  const match = matchItems(cells.map(key), old.map(key));
  const taken = new Set(match);
  return cells.map((cell, i) => {
    if (match[i] >= 0) return { ...cell, id: old[match[i]].id };
    // Most likely the same cell with another text.
    const before = old[i];
    if (before?.kind !== cell.kind || taken.has(i)) return cell;
    return { ...cell, id: before.id };
  });
}

/** Takes over what changed in the other files. */
export function withFiles(
  w: Workspace,
  notebook: string,
  changed: HostFile[],
  removed: string[],
): Workspace {
  const gone = new Set(removed);
  const fresh = new Map(
    changed.flatMap(readFile).map((doc) => [doc.name, doc] as const),
  );
  const files = w.files.flatMap((doc) => {
    if (doc.id === notebook) return [doc];
    const next = fresh.get(doc.name);
    fresh.delete(doc.name);
    if (next)
      return sameBytes(fileBytes(next), fileBytes(doc))
        ? [doc]
        : [{ ...next, id: doc.id }];
    return gone.has(doc.name) ? [] : [doc];
  });
  for (const doc of fresh.values())
    if (!files.some(({ name }) => name === doc.name)) files.push(doc);
  return { ...w, files };
}

/** What the other editor has to do to have the same files, except for the text
 * of the notebook. Nothing in Clover deletes a file there. `theirs` tells which
 * documents came from that editor. */
export function changesFor(
  before: Doc[],
  after: Doc[],
  {
    notebook,
    shown,
    theirs,
  }: {
    notebook: string;
    // The file that Clover wants to show.
    shown: string;
    theirs: (doc: Doc) => boolean;
  },
): ToHost[] {
  const known = new Map(before.map((doc) => [doc.id, doc]));
  return after.flatMap((doc): ToHost[] => {
    const old = known.get(doc.id);
    if (old === doc || theirs(doc)) return [];
    if (doc.id === notebook)
      return old && old.name !== doc.name
        ? [{ type: "rename", path: old.name, to: doc.name }]
        : [];
    const bytes = fileBytes(doc);
    if (old && sameBytes(fileBytes(old), bytes)) return [];
    return [
      {
        type: "write",
        path: doc.name,
        base64: toBase64(bytes),
        created: !old,
        show: doc.id === shown,
      },
    ];
  });
}
