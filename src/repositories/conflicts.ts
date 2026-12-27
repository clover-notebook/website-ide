import type { Doc } from "../model.ts";

// Where two people changed the same lines, the file holds both versions between
// these marks, like in Git. They travel with the file, so an unsolved conflict
// survives a reload. The wording is Clover's own, so that a file which merely
// mentions Git's marks is not taken for a conflict.
const start = "<<<<<<< Your version";
// Where the other version is from.
export type OtherVersion = "github" | "aside";
const middles: Record<OtherVersion, string> = {
  github: "======= GitHub’s version",
  aside: "======= Version you set aside",
};
const end = ">>>>>>> End of conflict";

export const writeConflict = (
  mine: string[],
  theirs: string[],
  from: OtherVersion = "github",
) => [start, ...mine, middles[from], ...theirs, end];

// Line numbers of the three marks, from 1.
export type Conflict = {
  start: number;
  middle: number;
  end: number;
  // The other version is one that was set aside, and not GitHub's.
  aside?: true;
};

export function findConflicts(text: string): Conflict[] {
  // Almost every text ends here, also while the user types.
  if (!text.includes(start)) return [];
  const found: Conflict[] = [];
  let from = 0;
  let split = 0;
  let aside: true | undefined;
  text.split("\n").forEach((line, i) => {
    if (line === start) [from, split] = [i + 1, 0];
    else if (from && !split && Object.values(middles).includes(line)) {
      split = i + 1;
      aside = line === middles.aside || undefined;
    } else if (line === end && split) {
      found.push({
        start: from,
        middle: split,
        end: i + 1,
        ...(aside && { aside }),
      });
      from = split = 0;
    }
  });
  return found;
}

export type FileConflict = { doc: Doc; cell?: string; line: number };

// The first conflict of each file that still has one.
export function filesWithConflicts(files: Doc[]): FileConflict[] {
  return files.flatMap((doc) => {
    const parts = doc.cells ?? [{ id: undefined, source: doc.source }];
    for (const { id, source } of parts) {
      const [first] = findConflicts(source);
      if (first) return [{ doc, cell: id, line: first.start }];
    }
    return [];
  });
}
