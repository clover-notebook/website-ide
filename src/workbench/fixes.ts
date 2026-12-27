import { fixed, type Fix } from "../fixes/fixes";
import { t } from "../i18n/translate";
import type { Doc, Workspace } from "../model";
import type { Notify } from "../notice";
import { withCells } from "../workspace";

function applyTo(doc: Doc, fix: Fix): Doc | undefined {
  if (!doc.cells) {
    const source = fixed(doc.source, fix);
    return source === undefined ? undefined : { ...doc, source };
  }
  const index = doc.cells.findIndex(({ id }) => id === fix.part);
  const cell = doc.cells[index];
  const source = cell && fixed(cell.source, fix);
  return source === undefined
    ? undefined
    : withCells(doc, doc.cells.with(index, { ...cell, source }));
}

/** Changes the code as one of the fixes of a problem says. */
export const fixesFor =
  (
    workspace: Workspace,
    patchFile: (id: string, patch: (doc: Doc) => Doc) => void,
    notify: Notify,
  ) =>
  (fix: Fix) => {
    const doc = workspace.files.find(({ id }) => id === fix.doc);
    if (!doc || !applyTo(doc, fix))
      return notify(
        t("The code changed there. Run or check it again to fix it."),
        "hint",
      );
    patchFile(doc.id, (current) => applyTo(current, fix) ?? current);
  };
