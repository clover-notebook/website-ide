import type { Doc, Workspace } from "../model.ts";
import { basename } from "../paths.ts";
import { isRunnable } from "../workspace.ts";
import { projectOptions } from "./projectOptions.ts";

/** One of the programs of a project. Its paths start at the workspace root. */
export type Program = {
  name: string;
  // The file with its main function.
  main: string;
  // As typed in a terminal.
  args: string;
  // The file that it reads as its input. Missing if the user types it.
  input?: string;
};

// A key press changes one file, so only that one is read again.
const mains = new WeakMap<Doc, boolean>();
function hasMain(doc: Doc) {
  let known = mains.get(doc);
  if (known === undefined)
    mains.set(doc, (known = /\bmain\s*\(/.test(doc.source)));
  return known;
}
/** The files that a program can start with, those with a main function first. */
export function mainFiles(files: Doc[]) {
  const sources = files.filter((doc) => !doc.cells && isRunnable(doc));
  return [
    ...sources.filter(hasMain),
    ...sources.filter((doc) => !hasMain(doc)),
  ];
}

/** The programs that the build file names, as far as it says how they start. */
export function builtPrograms(files: Doc[]): Program[] {
  return projectOptions(files, "").targets.flatMap(({ name, sources }) => {
    const own = files.filter(
      (doc) => sources.includes(doc.name) && isRunnable(doc) && !doc.cells,
    );
    const main =
      own.length === 1
        ? own[0]
        : (own.find((doc) => /^main\./.test(basename(doc.name))) ??
          own.find(hasMain));
    return main ? [{ name, main: main.name, args: "" }] : [];
  });
}

export function programsOf(files: Doc[]): Program[] {
  return projectOptions(files, "").programs ?? builtPrograms(files);
}

/** What Run starts. Undefined stands for the file on show. */
export function chosenProgram(w: Workspace) {
  if (w.program === undefined) return undefined;
  const program = programsOf(w.files).find(({ name }) => name === w.program);
  const doc = program && w.files.find(({ name }) => name === program.main);
  return doc && { ...program, doc };
}

/** A name that no other program has, from the name of its main file. */
export function programName(main: string, others: Program[]) {
  const name = basename(main).replace(/\.[^.]*$/, "") || "program";
  for (let number = 1; ; number++) {
    const next = number === 1 ? name : `${name}-${number}`;
    if (!others.some((other) => other.name === next)) return next;
  }
}
