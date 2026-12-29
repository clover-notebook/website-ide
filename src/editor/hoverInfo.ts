import { isHeader, isSource, languageOf } from "../language.ts";
import type { Doc } from "../model.ts";
import { resolveInclude } from "../paths.ts";
import { includeFolders } from "../project/projectOptions.ts";
import { includesOf } from "../userLibraries/library.ts";
import { commentOf, declarationsIn, type Declaration } from "./declarations.ts";
import { words } from "./preprocessor.ts";
import { reserved } from "./symbols.ts";

export type HoverInfo = {
  // The declaration, or several functions of one name.
  code: string[];
  // How many more functions have this name.
  more: number;
  comment: string;
  // The file that declares it, if it is another one.
  file?: string;
};

/** The name at a place, unless it is a word of the language. */
export function nameAt(source: string, offset: number, cpp: boolean) {
  const word = words(source).find((w) => w.from <= offset && offset <= w.to);
  if (!word || word.header || reserved(word.name, cpp ? "c++" : "c")) return;
  return word;
}

/**
 * Where to ask Clang about the name at `from`. A variable is only known behind
 * its own declaration, which says "auto" instead of the type.
 */
export function placeToAsk(source: string, from: number, cpp: boolean) {
  const own = declarationsIn(source, cpp).find(({ at }) => at === from);
  if (own?.kind !== "variable") return from;
  return source[own.shown] === "{" ? own.shown + 1 : own.to;
}

type Known = {
  // Such as "const char *", or empty for a type or a macro.
  type: string;
  // What follows the type: "add(int a, int b) const"
  shown: string;
  comment: string;
};

const clean = (text: string) =>
  text
    .replace(/\bstd::__\w+::/g, "std::")
    .replace(/\s*\b(_Nonnull|_Nullable|_Null_unspecified)\b/g, "")
    .replace(/\b__(size_t|restrict)\b/g, "$1")
    .trim();

/** What Clang says about one name where it could be written. */
export function readAnswer(output: string, name: string): Known[] {
  const found = new Map<string, Known>();
  for (const row of output.split("\n")) {
    if (!row.startsWith("COMPLETION: " + name)) continue;
    const match = /^COMPLETION: (\w+)(?:<.*?>)?(?: \([^)]*\))? : (.*)$/.exec(
      row,
    );
    if (match?.[1] !== name) continue;
    const [, type = "", rest] = /^(?:\[#(.*?)#\](?!\]))?(.*)$/.exec(match[2])!;
    // A comment follows the last mark, or a name without any.
    const [pattern, ...comment] = rest.split(" : ");
    const shown = clean(pattern.replace(/<#|#>|\{#|#\}|\[#|#\]/g, ""));
    found.set(type + shown, {
      type: clean(type),
      shown,
      comment: comment.join(" : "),
    });
  }
  return [...found.values()];
}

/** Writes a type and a name as a declaration: "int (*)(int)" with "f". */
export function declare(type: string, name: string) {
  const pointer = /^(.*?\(\s*(?:\w+::)?[*&]+)(\).*)$/.exec(type);
  if (pointer) return pointer[1] + name + pointer[2];
  const array = /^([^[]*?)\s*((?:\[\w*\])+)$/.exec(type);
  const [before, after] = array ? [array[1], array[2]] : [type, ""];
  return before + (/[*&]$/.test(before) ? "" : " ") + name + after;
}

type Part = { id: string; source: string; doc: Doc };
/** The code of a file, or of each cell of a notebook. */
export const partsOf = (doc: Doc): Part[] =>
  doc.cells
    ? doc.cells
        .filter((cell) => cell.kind !== "markdown")
        .map(({ id, source }) => ({ id, source, doc }))
    : [{ id: doc.id, source: doc.source, doc }];

/** The file and the headers of the workspace that it reaches. */
export function reached(file: Doc, files: Doc[]) {
  const headers = new Map(
    files.filter((f) => isHeader(f.name)).map((f) => [f.name, f]),
  );
  const folders = includeFolders(files, file.name);
  const found = [file];
  for (const doc of found)
    for (const { source } of partsOf(doc))
      for (const { name } of includesOf(source)) {
        const header = resolveInclude(headers, doc.name, name, folders);
        if (header && !found.includes(header)) found.push(header);
      }
  return found;
}

type Found = { part: Part; declaration: Declaration };
const isMember = ({ kind, owner }: Declaration) =>
  kind === "field" || (kind === "function" && owner !== undefined);

const longest = 14;
/** The text of a declaration as it was written, but not all of a long one. */
export function writtenAs({ part, declaration }: Found) {
  const { from, shown } = declaration;
  const { source } = part;
  const margin = /[ \t]*$/.exec(source.slice(0, from))![0];
  const lines = source
    .slice(from, shown)
    .trimEnd()
    .split("\n")
    .map((line) =>
      line.startsWith(margin) ? line.slice(margin.length) : line,
    );
  if (lines.length <= longest) return lines.join("\n");
  const last = lines.at(-1)!;
  return [...lines.slice(0, longest - 2), "  …", last].join("\n");
}

const plain = (text: string) =>
  text.replace(/\b(struct|class|enum|union)\s+|\s+/g, "");
// Only the types of the parameters, which is what tells functions apart.
const parametersOf = (text: string) =>
  plain(text)
    .replace(/^[^(]*\(/, "(")
    .replace(/=[^,)]*/g, "")
    .replace(/\)(?!.*\)).*$/, ")");

const shownFunctions = 4;

/**
 * What is known about the name at a place. `answer` is what Clang printed
 * there, or empty when it could not be asked.
 */
export function hoverInfo({
  file,
  files,
  id,
  source,
  offset,
  answer,
}: {
  file: Doc;
  files: Doc[];
  // The file or the notebook cell, whose text can be newer than that of `file`.
  id: string;
  source: string;
  offset: number;
  answer: string;
}): HoverInfo | undefined {
  const cpp = languageOf(file, files) === "c++";
  const word = nameAt(source, offset, cpp);
  if (!word) return;
  const { name, from } = word;
  const known = readAnswer(answer, name);
  const before = source.slice(Math.max(0, from - 200), from);
  const afterDot = /(\.|->)\s*(template\s+)?$/.test(before);
  const inScope = /::\s*(template\s+)?$/.test(before);

  const search = (docs: Doc[]) =>
    docs.flatMap(partsOf).flatMap((part): Found[] => {
      const live = part.id === id ? { ...part, source } : part;
      if (!live.source.includes(name)) return [];
      return declarationsIn(live.source, cpp)
        .filter((declaration) => declaration.name === name)
        .map((declaration) => ({ part: live, declaration }));
    });
  const near = reached(file, files);
  const all = search(near);

  const chosen = choose();
  function choose(): Found[] {
    const here = all.filter(
      ({ part, declaration }) => part.id === id && declaration.at === from,
    );
    if (here.length) return here;
    const members = all.filter(({ declaration }) => isMember(declaration));
    if (afterDot) return members;
    const local = all
      .filter(
        ({ part, declaration: { scope, at } }) =>
          part.id === id &&
          scope &&
          at < from &&
          scope.from <= from &&
          from < scope.to,
      )
      // The innermost one hides the others.
      .sort(
        (a, b) =>
          b.declaration.scope!.from - a.declaration.scope!.from ||
          b.declaration.at - a.declaration.at,
      );
    if (local.length && !inScope) return local.slice(0, 1);
    const shared = all.filter(
      ({ declaration }) => !declaration.scope && !isMember(declaration),
    );
    return shared.length || !cpp ? shared : members;
  }

  // Clang knows which of several it is.
  const fitting = known.length
    ? chosen.filter(({ part, declaration }) => {
        const { kind } = declaration;
        if (kind === "function")
          return (
            chosen.length < 2 ||
            !cpp ||
            known.some(
              ({ shown }) =>
                parametersOf(shown) ===
                parametersOf(
                  part.source.slice(declaration.at, declaration.shown),
                ),
            )
          );
        if (kind !== "field" || chosen.length < 2) return true;
        const own = part.source.slice(declaration.from, declaration.to);
        return known.some(({ type }) =>
          plain(own).startsWith(plain(type.replace(/[[(*&].*$/, ""))),
        );
      })
    : chosen;

  const [first] = fitting;
  // The same text again, as in a prototype and its function, is one thing.
  const texts = new Set(
    fitting.map(({ part, declaration }) =>
      declaration.kind === "function"
        ? parametersOf(part.source.slice(declaration.at, declaration.shown))
        : writtenAs({ part, declaration }),
    ),
  );
  const isClear =
    !!first && (texts.size === 1 || first.declaration.at === from);
  if (!isClear && !known.length) return;

  if (!isClear) {
    const functions = known.filter(({ shown }) => /^\w+(<.*>)?\(/.test(shown));
    const lines = (functions.length ? functions : known).map(line);
    // The library explains nothing about a type or a macro.
    if (!functions.length && !known[0].type) return;
    return {
      code: lines.slice(0, shownFunctions),
      more: Math.max(0, lines.length - shownFunctions),
      comment: known.find(({ comment }) => comment)?.comment ?? "",
    };
  }
  function line({ type, shown }: Known) {
    const callable = /^\w+(<.*>)?\(/.test(shown);
    if (!type) return shown;
    return callable
      ? type + (/[*&]$/.test(type) ? "" : " ") + shown
      : declare(type, shown);
  }

  const { declaration, part } = first;
  const { kind, shared, owner, number } = declaration;
  let code = writtenAs(first);
  const isVariable = kind === "variable" || kind === "field";
  if (
    isVariable &&
    known.length === 1 &&
    known[0].type &&
    (shared || code.length > 160 || /\b(auto|__auto_type)\b/.test(code))
  )
    code = line(known[0]);
  if (kind === "constant") {
    if (number !== undefined && !/=/.test(code)) code += ` = ${number}`;
    if (owner) code = `enum ${owner} { ${code} }`;
  } else if (kind === "field" && owner && !/^\w+::/.test(code))
    code += `  // in ${owner}`;

  // The comment is often only at one of them, or beside the function itself.
  const others = () =>
    kind === "function" && !declaration.scope
      ? search(
          files.filter(
            (f) => !near.includes(f) && !f.cells && isSource(f.name),
          ),
        ).filter(({ declaration }) => declaration.kind === "function")
      : [];
  const commented = (list: Found[]) => {
    for (const { part, declaration } of list) {
      const comment = commentOf(part.source, declaration);
      if (comment) return comment;
    }
  };
  return {
    code: [code],
    more: 0,
    comment: commented(fitting) ?? commented(others()) ?? "",
    file: part.doc.id === file.id ? undefined : part.doc.name,
  };
}
