import { useRef, type RefObject } from "react";
import { isDamagedNotebook } from "../contents";
import {
  importPlan,
  readImport,
  type Destination,
  type ImportBatch,
} from "../imports";
import { filesOf, readFolder, type FolderFile } from "../folderImport";
import { keepFiles, type WrittenFile } from "../keepFiles";
import type { Doc, Workspace } from "../model";
import { err } from "../runtime/protocol";
import type { Project } from "../storage";
import { freeWorkspaceName, insertFile } from "../workspace";
import type { Dialog } from "./types";
import type { History } from "./useHistory";
import type { Notify } from "../notice";
import { plural, t } from "../i18n/translate.ts";

function openedMessage(files: Doc[]) {
  const damaged = files.find(isDamagedNotebook);
  return damaged
    ? t("{name} is not a valid notebook, so it opened as text", {
        name: damaged.name,
      })
    : plural(files.length, "Opened {count} file", "Opened {count} files");
}

export function useImports({
  workspace,
  liveWorkspace,
  others,
  history,
  busy,
  clearProblems,
  switchTo,
  dialogOpen,
  showDialog,
  closeDialog,
  hideOverlay,
  notify,
}: {
  workspace: Workspace;
  // Reading files is asynchronous, so compare them with the latest workspace.
  liveWorkspace: RefObject<Workspace>;
  others: Project[];
  history: History;
  busy: boolean;
  clearProblems: () => void;
  switchTo: (project: Project, options?: { notice?: string }) => void;
  dialogOpen: boolean;
  showDialog: (dialog: Dialog) => void;
  closeDialog: () => void;
  hideOverlay: () => void;
  notify: Notify;
}) {
  const importing = useRef(false);
  const change = history.because({ kind: "imported" });

  // Reads one thing at a time, and says what went wrong with it.
  async function reading(read: () => Promise<void>) {
    if (dialogOpen || importing.current) return;
    importing.current = true;
    try {
      await read();
    } catch (e) {
      notify(t("Import failed · {problem}", { problem: err(e) }), "error");
    } finally {
      importing.current = false;
    }
  }
  const named = (batch: ImportBatch) => ({
    ...batch,
    name: freeWorkspaceName(batch.name, [
      liveWorkspace.current.name,
      ...others.map((p) => p.workspace.name),
    ]),
  });

  const importFiles = (input: File[]) =>
    reading(async () => {
      if (!input.length) return;
      const batch = await readImport(input);
      const current = liveWorkspace.current;
      const { files, conflicts, repeated, blocking } = importPlan(
        current,
        batch,
        "both",
      );
      if (
        batch.archive ||
        batch.skipped.length ||
        conflicts.length ||
        repeated ||
        blocking ||
        files.some((f, i) => f.name !== batch.files[i].name)
      ) {
        showDialog({ type: "import", batch: named(batch) });
        return;
      }
      change((old) => batch.files.reduce(insertFile, old));
      notify(openedMessage(batch.files));
      hideOverlay();
    });

  // A folder becomes a workspace of its own. It only asks when that is not
  // certain to be right.
  async function openRead(input: FolderFile[], ask: boolean) {
    if (!input.length) return notify(t("This folder has no files."), "hint");
    const batch = named(await readFolder(input));
    if (ask || busy || batch.skipped.length || !batch.files.length)
      return showDialog({ type: "import", batch });
    switchTo(
      {
        workspace: importPlan(liveWorkspace.current, batch, "separate").next,
        versions: [],
      },
      {
        notice: t(
          "Opened a copy of {name}. Export the workspace ZIP to get your changes back on your computer.",
          { name: batch.folder! },
        ),
      },
    );
  }
  const openFolder = (input: FolderFile[]) =>
    reading(() => openRead(input, false));

  // Files and folders that were dropped on the page.
  function drop(data: DataTransfer) {
    // The browser forgets the list right after the event.
    const entries = [...data.items].flatMap(
      (item) => item.webkitGetAsEntry?.() ?? [],
    );
    const files = [...data.files];
    const folder = entries.find((entry) => entry.isDirectory);
    if (!folder) return void importFiles(files);
    if (entries.length > 1)
      return notify(
        t("Drop one folder at a time, without other files."),
        "hint",
      );
    void reading(async () =>
      openRead(await filesOf(folder as FileSystemDirectoryEntry), true),
    );
  }

  // What a program wrote becomes part of the project.
  function keepWritten(files: WrittenFile[]) {
    change((old) => keepFiles(old, files));
    notify(
      plural(
        files.length,
        "{count} file is now in your project",
        "{count} files are now in your project",
      ),
    );
  }
  function applyImport(batch: ImportBatch, destination: Destination) {
    if (busy) return;
    const { next, blocking } = importPlan(workspace, batch, destination);
    if (destination === "separate")
      return switchTo({ workspace: next, versions: [] });
    if (blocking) return;
    change(next);
    clearProblems();
    closeDialog();
    notify(openedMessage(batch.files));
    hideOverlay();
  }
  return { importFiles, openFolder, drop, keepWritten, applyImport };
}
