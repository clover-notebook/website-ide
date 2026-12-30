import type { Workspace } from "../model.ts";

// What people who code together share of a workspace, without loading the rest.

/** Whether both hold the same files, whatever their outputs and tabs are. */
export const sameShared = (a: Workspace, b: Workspace) =>
  a.program === b.program &&
  (a.folders === b.folders ||
    JSON.stringify(a.folders ?? []) === JSON.stringify(b.folders ?? [])) &&
  (a.files === b.files ||
    (a.files.length === b.files.length &&
      a.files.every((doc, i) => {
        const other = b.files[i];
        return (
          doc === other ||
          (doc.id === other.id &&
            doc.name === other.name &&
            doc.source === other.source &&
            doc.bytes === other.bytes &&
            doc.executionMode === other.executionMode &&
            doc.language === other.language &&
            (doc.cells === other.cells ||
              (doc.cells?.length === other.cells?.length &&
                doc.cells!.every((cell, i) => {
                  const same = other.cells![i];
                  return (
                    cell.id === same.id &&
                    cell.kind === same.kind &&
                    cell.source === same.source
                  );
                }))))
        );
      })));

/** The text of a file or cell. */
export function textIn({ files }: Workspace, id: string) {
  for (const doc of files) {
    if (doc.id === id) return doc.source;
    const cell = doc.cells?.find((cell) => cell.id === id);
    if (cell) return cell.source;
  }
}
