import { counterpart } from "./counterpart.ts";
import type { Doc, Workspace } from "./model.ts";
import { openTabs, recentFiles } from "./workspace.ts";

// Two open files can be on show at once. `Workspace.active` is the one in use,
// which everything else follows, and `Workspace.beside` is the other.

/** The file beside the active one, if there is one. */
export function fileBeside(w: Workspace): Doc | undefined {
  const id = w.beside?.file;
  // It can be deleted, or closed, by code that does not know about it.
  if (!id || id === w.active || !w.tabs.includes(id)) return;
  return w.files.some((f) => f.id === w.active)
    ? w.files.find((f) => f.id === id)
    : undefined;
}

/** Shows a file next to the active one and goes to it. */
export function openBeside(w: Workspace, doc: Doc): Workspace {
  const other = fileBeside(w);
  if (other?.id === doc.id) return openTabs(w, doc);
  if (doc.id === w.active) {
    // It moves to the right, and what was open before it takes its place.
    const before = other ?? partner(w, doc);
    return before ? { ...w, beside: { file: before.id, first: true } } : w;
  }
  if (!w.files.some((f) => f.id === w.active)) return openTabs(w, doc);
  const first = other ? !w.beside!.first : true;
  return {
    ...openTabs({ ...w, beside: undefined }, doc),
    beside: { file: w.active, first },
  };
}

/** Takes a file off the screen. It keeps its tab, and the other stays. */
export function closeSide(w: Workspace, doc: Doc): Workspace {
  const other = fileBeside(w);
  const next = other && doc.id === w.active ? openTabs(w, other) : w;
  return { ...next, beside: undefined };
}

/** Shows a second file, first of all the header or the source of the active one, or only the active one again. */
export function toggleSides(w: Workspace): Workspace {
  if (fileBeside(w)) return { ...w, beside: undefined };
  const active = w.files.find((f) => f.id === w.active);
  const other = active && partner(w, active);
  if (!other) return w;
  // The user stays where they are.
  return {
    ...openTabs(w, active, [active, other]),
    beside: { file: other.id },
  };
}

const partner = (w: Workspace, doc: Doc) =>
  counterpart(doc, w.files) ??
  recentFiles(w, w.files.length).find((f) => f.id !== doc.id) ??
  w.files.find((f) => f.id !== doc.id && w.tabs.includes(f.id));
