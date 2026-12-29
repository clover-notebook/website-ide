import { t } from "../i18n/translate.ts";
import { resolvePath } from "../paths.ts";
import type { Program } from "./programs.ts";
import { defineName, isDefine } from "./buildOptions.ts";

// What the user sets for a project. It is a file of the project, so that it
// goes wherever the project goes: to GitHub, into a ZIP and to other people.
export const projectFileName = "clover-project.json";

// A missing field follows the build file of the project.
export type ProjectFile = {
  // Folders to look for headers in, from the folder of this file.
  include?: string[];
  // "NAME" or "NAME=value".
  defines?: string[];
  // Their paths also start at the folder of this file.
  programs?: Program[];
};

const wrong = (field: string, expected: string) =>
  Error(
    t('{manifestName}: "{field}" must be {expected}.', {
      manifestName: projectFileName,
      field,
      expected,
    }),
  );

function parse(text: string): Record<string, unknown> {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw Error(
      t("{manifestName} is not valid JSON.", { manifestName: projectFileName }),
    );
  }
  if (!data || typeof data !== "object" || Array.isArray(data))
    throw Error(
      t("{manifestName} must hold an object in {braces}.", {
        manifestName: projectFileName,
        braces: "{ }",
      }),
    );
  return data as Record<string, unknown>;
}

export function readProjectFile(text: string): ProjectFile {
  const { include, defines, programs } = parse(text);
  const result: ProjectFile = {};
  if (include !== undefined) {
    if (
      !Array.isArray(include) ||
      !include.every((path) => typeof path === "string")
    )
      throw wrong(
        "include",
        t("a list such as {example}", { example: '["include"]' }),
      );
    result.include = include.map((path: string) => resolvePath(path));
  }
  if (defines !== undefined) {
    const list =
      defines && typeof defines === "object" && !Array.isArray(defines)
        ? Object.entries(defines).map(([name, value]) =>
            value === true ? name : `${name}=${value}`,
          )
        : undefined;
    if (!list?.every(isDefine))
      throw wrong(
        "defines",
        t("an object such as {example}", { example: '{ "MAX_ITEMS": 64 }' }),
      );
    result.defines = list;
  }
  if (programs !== undefined) {
    const list = Array.isArray(programs) ? programs.map(readProgram) : [];
    const names = new Set(list.map((program) => program?.name));
    if (
      !Array.isArray(programs) ||
      !list.every(Boolean) ||
      names.size < list.length
    )
      throw wrong(
        "programs",
        t("a list such as {example}, each with another name", {
          example: '[{ "name": "app", "main": "src/main.c" }]',
        }),
      );
    result.programs = list as Program[];
  }
  return result;
}

function readProgram(data: unknown): Program | undefined {
  if (!data || typeof data !== "object") return undefined;
  const {
    name,
    main,
    arguments: args = "",
    input,
  } = data as Record<string, unknown>;
  if (typeof name !== "string" || !name.trim()) return undefined;
  if (typeof main !== "string" || !main || typeof args !== "string")
    return undefined;
  if (input !== undefined && typeof input !== "string") return undefined;
  return {
    name: name.trim(),
    main: resolvePath(main),
    args,
    ...(input && { input: resolvePath(input) }),
  };
}

// What the file says about a program that Clover Notebook doesn't know.
function unknownFields(programs: unknown, name: string, at: number) {
  if (!Array.isArray(programs)) return {};
  const known =
    programs.find((program) => program?.name === name) ?? programs[at];
  if (!known || typeof known !== "object") return {};
  const { name: _, main, arguments: args, input, ...others } = known;
  return others;
}

/** The new text of the file. Fields that Clover doesn't know stay in it. */
export function writeProjectFile(text: string, settings: ProjectFile) {
  const { include, defines, programs, ...others } = text.trim()
    ? parse(text)
    : {};
  const values = defines && typeof defines === "object" ? defines : {};
  const data = {
    ...(settings.include && { include: settings.include }),
    ...(settings.defines && {
      defines: Object.fromEntries(
        settings.defines.map((define) => {
          const name = defineName(define);
          const value = define.slice(name.length + 1);
          // Keeps 64 a number and "64" a text, as the user wrote them.
          const known = (values as Record<string, unknown>)[name];
          if (define === name) return [name, true];
          if (known !== undefined && String(known) === value)
            return [name, known];
          return [name, /^(0|-?[1-9]\d{0,14})$/.test(value) ? +value : value];
        }),
      ),
    }),
    ...(settings.programs && {
      programs: settings.programs.map(({ name, main, args, input }, at) => ({
        ...unknownFields(programs, name, at),
        name,
        main,
        ...(args.trim() && { arguments: args.trim() }),
        ...(input && { input }),
      })),
    }),
    ...others,
  };
  return Object.keys(data).length ? JSON.stringify(data, null, 2) + "\n" : "";
}
