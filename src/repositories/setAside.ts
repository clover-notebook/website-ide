import { docFromBytes } from "../contents.ts";
import {
  uid,
  type OpenedRepository,
  type SetAside,
  type Workspace,
} from "../model.ts";
import { blobSha, hashKind } from "../sync/blob.ts";
import { readContents, syncedBytes } from "../sync/content.ts";
import { GitHubError } from "../sync/github.ts";
import { applyMerge, planMerge, type Merged } from "../sync/merge.ts";
import type { Change } from "./commit.ts";
import { filesWithConflicts } from "./conflicts.ts";
import { mergeDoc } from "./merge.ts";
import { pathBefore, undoChanges } from "./undo.ts";
import { t } from "../i18n/translate.ts";

// Changes that are set aside leave the files, which are then as in the last
// commit, and come back when the user wants them: on the same branch, on another
// one or on top of newer commits. They are part of the workspace.

const checkSolved = (w: Workspace) => {
  if (filesWithConflicts(w.files).length)
    throw new GitHubError("other", t("Solve the conflicts you have first."));
};

export function setChangesAside(
  w: Workspace,
  opened: OpenedRepository,
  changes: Change[],
  committed: Map<string, Uint8Array>,
  when = Date.now(),
): Workspace {
  checkSolved(w);
  const files = changes.flatMap((change): SetAside["files"] => {
    const { path, content } = change;
    const name = pathBefore(change);
    // As Clover writes it, so that a notebook does not look edited later.
    const before =
      name === undefined
        ? undefined
        : syncedBytes(docFromBytes(name, committed.get(name)!));
    return name === path || name === undefined || !content
      ? [{ path, before, after: content }]
      : // Renamed: gone from one path and new at another.
        [
          { path: name, before },
          { path, after: content },
        ];
  });
  const aside = { id: uid(), when, branch: opened.branch, files };
  return {
    ...undoChanges(w, changes, committed),
    setAside: [aside, ...(w.setAside ?? [])],
  };
}

export const forgetAside = (w: Workspace, id: string): Workspace => {
  const left = (w.setAside ?? []).filter((aside) => aside.id !== id);
  return { ...w, setAside: left.length ? left : undefined };
};

export type BroughtBack = Pick<Merged, "conflicts"> & {
  // The files it was made for. It is wrong for any others.
  files: Workspace["files"];
  apply: (w: Workspace) => Workspace;
  // Whether both versions are in some file, or in two, for the user to choose.
  clashes: boolean;
};

// Puts them on top of the files as they are now. Where the user or a newer
// commit changed the same lines, both versions stay, and so do the changes that
// were set aside, until the user deletes them.
export async function bringBack(
  w: Workspace,
  opened: OpenedRepository,
  aside: SetAside,
): Promise<BroughtBack> {
  checkSolved(w);
  const kind = hashKind(opened.commit);
  const incoming = new Map<string, Uint8Array>();
  const base: Record<string, string> = {};
  const files = new Map<string, string>();
  for (const { path, before, after } of aside.files) {
    if (before) {
      base[path] = await blobSha(before, kind);
      incoming.set(base[path], before);
    }
    if (after) {
      const sha = await blobSha(after, kind);
      files.set(path, sha);
      incoming.set(sha, after);
    }
  }
  const paths = new Set(aside.files.map(({ path }) => path));
  const local = new Map(
    [...(await readContents(w, kind))].filter(([path]) => paths.has(path)),
  );
  const target = { files, blocked: new Set<string>() };
  const steps = planMerge(local, base, target);
  const place = { id: "", name: w.name, folders: [] };
  const merge = (old: Workspace) =>
    applyMerge(old, {
      steps,
      remote: { ...place, ...target, folder: "" },
      incoming,
      base: { ...place, repository: opened.id, files: base },
      repository: opened.id,
      combine: (doc, theirs) =>
        mergeDoc(doc, incoming.get(base[doc.name]), theirs, "aside"),
      copyMark: "-aside",
    });
  const { workspace, conflicts } = merge(w);
  const clashes =
    conflicts.length > 0 || filesWithConflicts(workspace.files).length > 0;
  return {
    files: w.files,
    conflicts,
    clashes,
    apply(old) {
      // `sync` is for workspaces that are synced, which this one is not.
      const { sync: _, ...next } = merge(old).workspace;
      return clashes ? next : forgetAside(next, aside.id);
    },
  };
}
