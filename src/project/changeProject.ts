import { newDoc, type Workspace } from "../model.ts";
import { dirname, parents, relativePath } from "../paths.ts";
import { isHeader } from "../language.ts";
import { deleteFiles, insertFile, patchDoc } from "../workspace.ts";
import type { BuildOptions } from "./buildOptions.ts";
import { builtPrograms, programsOf, type Program } from "./programs.ts";
import { projectOptions } from "./projectOptions.ts";
import {
  readProjectFile,
  writeProjectFile,
  type ProjectFile,
} from "./projectFile.ts";

const same = (a: string[], b: string[]) =>
  a.length === b.length && a.every((item, i) => item === b[i]);

const written = (from: string, folder: string) =>
  relativePath(from, folder).replace(/\/$/, "") || ".";

/**
 * The workspace with these settings for the programs around `program`. What the
 * build file says already is not written down, so that it is still followed.
 */
export function changeProject(
  w: Workspace,
  program: string,
  { include, defines }: BuildOptions,
): Workspace {
  const { build, path } = projectOptions(w.files, program);
  return writeSettings(w, path, {
    include: same(include, build.include)
      ? undefined
      : include.map((folder) => written(dirname(path), folder)),
    defines: same(defines, build.defines) ? undefined : defines,
  });
}

/** The workspace with this list of programs. */
export function changePrograms(w: Workspace, programs: Program[]): Workspace {
  const { path } = projectOptions(w.files, "");
  const text = JSON.stringify(programs);
  if (text === JSON.stringify(programsOf(w.files))) return w;
  return writeSettings(w, path, {
    programs:
      text === JSON.stringify(builtPrograms(w.files))
        ? undefined
        : programs.map(({ input, ...own }) => ({
            ...own,
            main: written(dirname(path), own.main),
            ...(input && { input: written(dirname(path), input) }),
          })),
  });
}

function writeSettings(w: Workspace, path: string, settings: ProjectFile) {
  const doc = w.files.find((file) => file.name === path);
  const before = doc ? readProjectFile(doc.source) : {};
  const text = writeProjectFile(doc?.source ?? "", { ...before, ...settings });
  if (doc)
    return text
      ? patchDoc(w, doc.id, (current) => ({ ...current, source: text }))
      : deleteFiles(w, [doc]);
  if (!text) return w;
  // Stays in the background, because the user is in the middle of something else.
  const { files } = insertFile(w, newDoc(path, text));
  return { ...w, files };
}

/** The folders of a workspace that hold headers, and those above them. */
export function headerFolders(w: Workspace) {
  const direct = new Set<string>();
  const above = new Set<string>();
  for (const { name } of w.files) {
    if (!isHeader(name)) continue;
    direct.add(dirname(name));
    for (const folder of parents(dirname(name))) above.add(folder);
  }
  return [...new Set([...direct, ...above])]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b));
}

/** The folders that would let a program find a header by this name. */
export function foldersWith(w: Workspace, header: string) {
  if (header.startsWith(".")) return [];
  return w.files
    .filter(({ name }) => name.endsWith("/" + header))
    .map(({ name }) => name.slice(0, -header.length - 1));
}
