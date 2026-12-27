import { docFromBytes, fileBytes } from "./contents.ts";
import { allFolders, unique, validPath, type Workspace } from "./model.ts";
import { sameBytes } from "./sync/content.ts";

export type WrittenFile = { name: string; data: Uint8Array };

/** Whether the workspace has this file with exactly these contents. */
export const isKept = (w: Workspace, { name, data }: WrittenFile) => {
  const doc = w.files.find((file) => file.name === name);
  return !!doc && sameBytes(fileBytes(doc), data);
};

/**
 * Puts files that a program wrote into the workspace, at the path where it
 * wrote them. An existing file gets the new contents and stays the same file,
 * so its tab and its history go on.
 */
export function keepFiles(w: Workspace, written: WrittenFile[]): Workspace {
  let files = w.files;
  for (const { name, data } of written) {
    if (!validPath(name)) continue;
    const old = files.find((file) => file.name === name);
    if (old) {
      const { id } = old;
      files = files.map((file) =>
        file === old ? { ...docFromBytes(name, data), id } : file,
      );
      continue;
    }
    // Names that differ only in capital letters can't be side by side on most
    // computers.
    const taken = files.some(
      (file) => file.name.toLowerCase() === name.toLowerCase(),
    );
    files = [
      ...files,
      docFromBytes(
        taken ? unique(name, files, allFolders({ ...w, files })) : name,
        data,
      ),
    ];
  }
  return { ...w, files };
}
