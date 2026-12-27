import { readImport, type ImportBatch } from "./imports.ts";
import { dirname, parents } from "./paths.ts";
import { t } from "./i18n/translate.ts";

/** A file of a folder on the computer, with its path from that folder's parent. */
export type FolderFile = { file: File; path: string };

// Packages and settings that tools download or make again by themselves.
const madeByTools =
  /^(.*\/)?(node_modules|\.vs|\.cache|__pycache__|\.ccls-cache|cmake-build-[^/]*)(?=\/)/i;
// What a compiler makes on the computer. It can't be used here.
const compiled = /\.(o|obj|exe|pdb|ilk|gch|pch)$/i;

/**
 * Reads a whole folder as the files of a project. Its own name is not part of
 * their paths. What a build or a tool made is left out and reported once for
 * each folder, because it is large and can be made again.
 */
export async function readFolder(input: FolderFile[]): Promise<ImportBatch> {
  const root = input[0].path.split("/")[0];
  const paths = new Map(
    input.map(({ file, path }) => [file, path.slice(root.length + 1)]),
  );
  // CMake keeps this file in the folder that it builds in.
  const builds = new Set(
    [...paths.values()]
      .filter((path) => path.endsWith("/CMakeCache.txt"))
      .map(dirname),
  );
  const left = new Set<string>();
  const batch = await readImport([...paths.keys()], {
    pathOf: (file) => paths.get(file)!,
    unpack: false,
    wanted(path) {
      const place =
        parents(path).find((folder) => builds.has(folder)) ??
        path.match(madeByTools)?.[0] ??
        (compiled.test(path) ? path : undefined);
      if (place) left.add(place);
      return !place;
    },
  });
  return {
    ...batch,
    name: root.trim().slice(0, 48) || batch.name,
    folder: root,
    made: [...left].map((path) => ({
      path,
      reason: t("Made by a build or a tool"),
    })),
  };
}

type Entry = FileSystemEntry;
const listed = (folder: FileSystemDirectoryEntry) => {
  const reader = folder.createReader();
  // A browser gives at most 100 entries at a time, and none at the end.
  const more = async (before: Entry[]): Promise<Entry[]> => {
    const next = await new Promise<Entry[]>((done, failed) =>
      reader.readEntries(done, failed),
    );
    return next.length ? more([...before, ...next]) : before;
  };
  return more([]);
};
// Stops at a folder that is far too large, before reading its file list whole.
const mostFiles = 20_000;

/** All files of a folder that was dropped on the page. */
export async function filesOf(folder: FileSystemDirectoryEntry) {
  const files: FolderFile[] = [];
  async function visit(directory: FileSystemDirectoryEntry, path: string) {
    // Never needed, and often the largest part of a folder.
    if (/^(\.git|node_modules)$/i.test(directory.name) && path.includes("/"))
      return;
    for (const entry of await listed(directory)) {
      const name = path + "/" + entry.name;
      if (entry.isDirectory)
        await visit(entry as FileSystemDirectoryEntry, name);
      else {
        const file = await new Promise<File>((done, failed) =>
          (entry as FileSystemFileEntry).file(done, failed),
        );
        files.push({ file, path: name });
        if (files.length > mostFiles)
          throw Error(t("This folder has too many files."));
      }
    }
  }
  await visit(folder, folder.name);
  return files;
}
