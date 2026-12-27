import type { Dispatch, SetStateAction } from "react";
import type { OpenedRepository, SetAside, Workspace } from "../model";
import type { Notify } from "../notice";
import { basename } from "../paths";
import { listChanges, type Change } from "../repositories/commit";
import {
  bringBack,
  forgetAside,
  setChangesAside,
} from "../repositories/setAside";
import { pathBefore, undoChanges } from "../repositories/undo";
import { err } from "../runtime/protocol";
import { plural, t } from "../i18n/translate";

export type Uncommitted = "undoing" | "aside" | "back";
export type ChangeFiles = (
  because: "undone" | "aside" | "back",
) => Dispatch<SetStateAction<Workspace>>;

const parallelDownloads = 6;

// What can happen to changes besides a commit: undo them, or set them aside and
// bring them back later.
export function useUncommitted({
  opened,
  current,
  read,
  changeFiles,
  blocked,
  setBusy,
  setError,
  onReceive,
  notify,
}: {
  opened?: OpenedRepository;
  // The workspace as it is now. The user can type during a download.
  current: () => Workspace;
  // A file as it was in the last commit.
  read: (path: string) => Promise<Uint8Array>;
  changeFiles: ChangeFiles;
  blocked: boolean;
  setBusy: (busy?: Uncommitted) => void;
  setError: (error: string) => void;
  // Files changed under the editor.
  onReceive: () => void;
  notify: Notify;
}) {
  async function readAll(changes: Change[]) {
    const paths = changes.flatMap((change) => pathBefore(change) ?? []);
    const found = new Map<string, Uint8Array>();
    const work = async () => {
      for (let path = paths.pop(); path !== undefined; path = paths.pop())
        found.set(path, await read(path));
    };
    await Promise.all(Array.from({ length: parallelDownloads }, work));
    return found;
  }

  // `prepare` works on the files as they are, and starts again if the user
  // changed them meanwhile. It answers undefined if there is nothing to do.
  async function change(
    busy: Uncommitted,
    prepare: (
      w: Workspace,
      opened: OpenedRepository,
    ) => Promise<
      { apply: (w: Workspace) => Workspace; done: () => void } | undefined
    >,
  ) {
    if (!opened || blocked) return;
    setBusy(busy);
    setError("");
    try {
      for (;;) {
        const w = current();
        const next = await prepare(w, opened);
        if (!next) return;
        if (current().files !== w.files) continue;
        changeFiles(busy === "undoing" ? "undone" : busy)((old) =>
          old.files === w.files ? next.apply(old) : old,
        );
        onReceive();
        next.done();
        return;
      }
    } catch (problem) {
      setError(err(problem));
    } finally {
      setBusy(undefined);
    }
  }

  return {
    undo: ({ path }: Change) =>
      change("undoing", async (w, opened) => {
        const changes = (await listChanges(w, opened)).filter(
          (change) => change.path === path,
        );
        if (!changes.length) return;
        const committed = await readAll(changes);
        const name = basename(path);
        const apply = (old: Workspace) => undoChanges(old, changes, committed);
        // Here a problem is shown to the user.
        apply(w);
        return {
          apply,
          done: () =>
            notify(
              changes[0].kind === "deleted"
                ? t("{name} is back", { name })
                : t("Undid the changes to {name}. History still has them.", {
                    name,
                  }),
            ),
        };
      }),
    setAside: () =>
      change("aside", async (w, opened) => {
        const changes = await listChanges(w, opened);
        if (!changes.length) return;
        const committed = await readAll(changes);
        const apply = (old: Workspace) =>
          setChangesAside(old, opened, changes, committed);
        // Here a problem is shown to the user.
        apply(w);
        return {
          apply,
          done: () =>
            notify(
              plural(
                changes.length,
                "Set aside the changes to {count} file",
                "Set aside the changes to {count} files",
              ),
            ),
        };
      }),
    bringBack: (aside: SetAside) =>
      change("back", async (w, opened) => {
        const { apply, clashes, conflicts } = await bringBack(w, opened, aside);
        return {
          apply,
          done: () =>
            clashes
              ? notify(
                  conflicts.length
                    ? t(
                        "Your files changed in the same place. The version you set aside of {file} is in {copy}.",
                        {
                          file: basename(conflicts[0].path),
                          copy: basename(conflicts[0].copy),
                        },
                      )
                    : t(
                        "Your files changed in the same place. Choose what to keep there, then delete the changes set aside.",
                      ),
                  "hint",
                )
              : notify(t("Brought back your changes")),
        };
      }),
    forget: (id: string) => changeFiles("aside")((old) => forgetAside(old, id)),
  };
}
