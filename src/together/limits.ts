import type { Workspace } from "../model.ts";

// How many people can join. The relay takes a few more, who wait.
export const mostGuests = 15;

/** Workspaces with more than this are not shared. */
export const largestShared = 20 * 1024 * 1024;
export const mostSharedFiles = 3000;
export function sizeOf({ files }: Workspace) {
  let size = 0;
  for (const doc of files) {
    size += doc.source.length + (doc.bytes?.length ?? 0);
    for (const cell of doc.cells ?? []) size += cell.source.length;
  }
  return size;
}
