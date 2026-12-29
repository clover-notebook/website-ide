import type { Doc } from "../../model.ts";
import { basename, dirname, join, resolvePath } from "../../paths.ts";

/**
 * The file that someone means with `:e list.c`: its path from the open file or
 * from the workspace, or else its name if only one file has it.
 */
export function fileNamed(name: string, from: Doc | undefined, files: Doc[]) {
  const at = (path: string) => files.find((file) => file.name === path);
  const exact =
    at(resolvePath(join(dirname(from?.name ?? ""), name))) ??
    at(resolvePath(name));
  if (exact) return exact;
  const same = files.filter((file) => basename(file.name) === name);
  return same.length === 1 ? same[0] : undefined;
}
