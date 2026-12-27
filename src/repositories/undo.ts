import { docFromBytes } from "../contents.ts";
import type { Doc, Workspace } from "../model.ts";
import { GitHubError } from "../sync/github.ts";
import { receiveDoc } from "../sync/merge.ts";
import {
  deleteFiles,
  fileNameProblem,
  insertFile,
  openTabs,
  renameDoc,
  startFile,
} from "../workspace.ts";
import type { Change } from "./commit.ts";
import { t } from "../i18n/translate.ts";

// The path of a changed file in the last commit. A new file has none.
export const pathBefore = ({ path, from, kind }: Change) =>
  kind === "added" ? undefined : (from ?? path);

// Takes changed files back to the last commit. `committed` holds each of them as
// it was there, by its path in that commit.
export function undoChanges(
  old: Workspace,
  changes: Change[],
  committed: Map<string, Uint8Array>,
): Workspace {
  const docOf = new Map(old.files.map((doc) => [doc.name, doc]));
  // New files go first, because one of them can be in the way of an old one.
  const added = changes.flatMap(({ path, kind }) => {
    const doc = docOf.get(path);
    return kind === "added" && doc ? [doc] : [];
  });
  let w = added.length ? deleteFiles(old, added) : old;
  for (const change of changes) {
    const name = pathBefore(change);
    if (name === undefined) continue;
    const bytes = committed.get(name)!;
    // The user may have deleted it a moment ago.
    const doc = w.files.find((file) => file.name === change.path);
    if (doc?.name !== name && fileNameProblem(name, w, doc))
      throw new GitHubError(
        "other",
        t(
          "{name} can’t come back, because another file or folder has this name now. Rename that one first.",
          { name },
        ),
      );
    const next: Doc = doc
      ? receiveDoc(doc.name === name ? doc : renameDoc(doc, name), bytes)
      : docFromBytes(name, bytes);
    w = {
      ...w,
      files: doc
        ? w.files.map((file) => (file === doc ? next : file))
        : [...w.files, next],
    };
  }
  if (w.files.some(({ id }) => id === w.active)) return w;
  const start = startFile(w.files);
  return start ? { ...w, active: start.id, tabs: [start.id] } : w;
}

const sameFile = (w: Workspace, version: Doc) =>
  w.files.find(({ name }) => name === version.name);
// Why an earlier version of a file can't be in the workspace, if it can't.
export const versionProblem = (w: Workspace, version: Doc) =>
  sameFile(w, version) ? undefined : fileNameProblem(version.name, w);
// Puts it in the place of the file as it is now, or adds a file that is gone.
export function takeVersion(w: Workspace, version: Doc): Workspace {
  const doc = sameFile(w, version);
  if (!doc) return insertFile(w, version);
  const next = { ...version, id: doc.id };
  const files = w.files.map((file) => (file === doc ? next : file));
  return openTabs({ ...w, files }, next);
}
