import { isCodeFile, isHeader } from "./language.ts";
import type { Doc } from "./model.ts";
import { basename, dirname, relativePath, splitExtension } from "./paths.ts";

const stem = (path: string) => splitExtension(basename(path))[0];
// How many folders are between two files.
const distance = (from: string, to: string) =>
  relativePath(dirname(from), to).split("/").length;

/**
 * The source of a header, or the header of a source: the nearest file with the
 * same name.
 */
export function counterpart(file: Doc, files: Doc[]): Doc | undefined {
  if (file.cells || !isCodeFile(file.name)) return;
  return files
    .filter(
      ({ name }) =>
        isCodeFile(name) &&
        isHeader(name) !== isHeader(file.name) &&
        stem(name) === stem(file.name),
    )
    .sort(
      (a, b) =>
        distance(file.name, a.name) - distance(file.name, b.name) ||
        a.name.localeCompare(b.name),
    )[0];
}
