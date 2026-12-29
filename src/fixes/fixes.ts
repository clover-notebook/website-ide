import type { Doc } from "../model.ts";
import { cellIndex, type Problem } from "../notebook.ts";
import { t } from "../i18n/translate.ts";
import { matchItems } from "../matchItems.ts";
import { includeFor } from "./headerFor.ts";
import type { Edit, Suggestion } from "./suggestions.ts";

// What one click can do about a problem: what Clang proposes, and the missing
// header, of which Clang only knows a few.

type Change = { from: number; to: number; insert: string };
export type Fix = {
  // What it does, such as "Insert ;".
  label: string;
  // The file, and the cell of a notebook.
  doc: string;
  part: string;
  // The text that Clang saw, in which the changes are.
  source: string;
  // In order, from the start of the text.
  changes: Change[];
};

type Part = { doc: Doc; id: string; source: string };
function partOf(file: string, root: Doc, files: Doc[]): Part | undefined {
  const index = cellIndex(file);
  const doc = index === undefined ? files.find((f) => f.name === file) : root;
  const part = index === undefined ? doc : doc?.cells?.[index];
  return doc && part && { doc, id: part.id, source: part.source };
}

/** Where a line and a column in bytes are, both counted from 1. */
export function offsetAt(source: string, line: number, col: number) {
  let start = 0;
  for (let n = 1; n < line; n++) {
    start = source.indexOf("\n", start) + 1;
    if (!start) return;
  }
  let at = start;
  for (let bytes = 1; bytes < col; at++) {
    const code = source.charCodeAt(at);
    if (Number.isNaN(code) || code === 10) return;
    // Two of these make a letter of four bytes.
    const half = code >= 0xd800 && code < 0xe000;
    bytes += code < 0x80 ? 1 : code < 0x800 || half ? 2 : 3;
  }
  return at;
}

function changesOf(source: string, edits: Edit[]) {
  const changes: Change[] = [];
  for (const { line, col, endLine, endCol, text } of edits) {
    const from = offsetAt(source, line, col);
    const to = offsetAt(source, endLine, endCol);
    if (from === undefined || to === undefined || to < from) return;
    changes.push({ from, to, insert: text });
  }
  changes.sort((a, b) => a.from - b.from || a.to - b.to);
  const apart = changes.every(({ from }, i) => !i || changes[i - 1].to <= from);
  return apart && changes.length ? changes : undefined;
}

export function applyChanges(source: string, changes: Change[]) {
  let result = "";
  let at = 0;
  for (const { from, to, insert } of changes) {
    result += source.slice(at, from) + insert;
    at = to;
  }
  return result + source.slice(at);
}

const longest = 40;
function labelOf(source: string, changes: Change[]) {
  const [first] = changes;
  const { from } = first;
  const { to } = changes.at(-1)!;
  const old = source.slice(from, to).trim();
  const text = applyChanges(
    source.slice(from, to),
    changes.map((change) => ({
      ...change,
      from: change.from - from,
      to: change.to - from,
    })),
  ).trim();
  if ((old + text).includes("\n") || old.length + text.length > 2 * longest)
    return t("Change it as Clang suggests");
  if (!old) return t("Insert {code}", { code: text });
  if (!text) return t("Remove {code}", { code: old });
  return t("Change {before} to {after}", { before: old, after: text });
}

function fromClang(
  { file, edits }: Suggestion,
  root: Doc,
  files: Doc[],
): Fix | undefined {
  const part = partOf(file, root, files);
  const changes = part && changesOf(part.source, edits);
  // A change that changes nothing visible has no name.
  if (
    !changes ||
    changes.every(({ from, to, insert }) => from === to && !insert)
  )
    return;
  const { doc, id, source } = part;
  return {
    label: labelOf(source, changes),
    doc: doc.id,
    part: id,
    source,
    changes,
  };
}

const unknownName = [
  /^use of undeclared identifier '(\w+)'/,
  /^call to undeclared (?:library )?function '(\w+)'/,
  /^unknown type name '(\w+)'/,
  /^no (?:type|member|template) named '(\w+)'(?: in namespace '[\w:]+')?(?:;|$)/,
  /undefined template '([\w:]+)</,
  /incomplete type '(?:struct |const )*([\w:]+)/,
];
/** The name that the compiler does not know, with the scope before it. */
export function missingName(message: string, source: string, at: number) {
  const name = unknownName
    .map((pattern) => pattern.exec(message)?.[1])
    .find((found) => found);
  if (!name || name.includes("::")) return name;
  // "std" alone is unknown before the first header, so look what follows it.
  const after = /^[\w:]*\w/.exec(source.slice(at, at + 200))?.[0];
  if (name === "std") return after;
  const scope = /(?:\w+\s*::\s*)+$/.exec(
    source.slice(Math.max(0, at - 200), at),
  );
  return (scope?.[0].replace(/\s/g, "") ?? "") + name;
}

/** Where a new #include goes: after the others, or else at the top. */
export function placeForInclude(source: string) {
  const rows = source.split("\n");
  let depth = 0;
  let guard = 0;
  let last = -1;
  let top = 0;
  let comment = false;
  let code = false;
  for (const [i, row] of rows.entries()) {
    const text = row.trim();
    if (comment || text.startsWith("/*")) {
      comment = !text.includes("*/");
      // A comment at the start is about the file, one below it about the code.
      if (!code && top === i) top = i + 1;
      continue;
    }
    if (text.startsWith("//")) {
      if (!code && top === i) top = i + 1;
      continue;
    }
    if (!text) continue;
    const [, word] = /^#\s*(\w+)/.exec(text) ?? [];
    if (word === "include" && depth <= guard) last = i;
    else if (word?.startsWith("if")) {
      depth++;
      const name = /^#\s*ifndef\s+(\w+)/.exec(text)?.[1];
      // The guard of a header is around all of it.
      if (!code && name && rows[i + 1]?.includes(name)) {
        guard = 1;
        top = i + 2;
      }
    } else if (word === "endif") depth--;
    else if (word === "pragma" && !code && /\bonce\b/.test(text)) top = i + 1;
    if (!word) {
      code = true;
      // Later ones are there for a reason of their own.
      if (last >= 0) break;
    }
  }
  const row = last >= 0 ? last + 1 : top;
  const at = rows.slice(0, row).reduce((sum, text) => sum + text.length + 1, 0);
  return { at: Math.min(at, source.length), first: last < 0 };
}

function forHeader(problem: Problem, part: Part, files: Doc[]) {
  const { doc, id, source } = part;
  const at = offsetAt(source, problem.line, problem.col);
  if (at === undefined) return;
  const name = missingName(problem.message, source, at);
  const line = name && includeFor(name, doc, files, source);
  if (!line) return;
  const place = placeForInclude(source);
  const before = place.at && source[place.at - 1] !== "\n" ? "\n" : "";
  // An empty line sets it apart from the code.
  const gap =
    place.first && source.slice(place.at).trimStart() !== source.slice(place.at)
      ? ""
      : place.first
        ? "\n"
        : "";
  return {
    label: t("Add {line}", { line }),
    doc: doc.id,
    part: id,
    source,
    changes: [
      { from: place.at, to: place.at, insert: `${before}${line}\n${gap}` },
    ],
  };
}

// scanf("%d", x) needs &x, which Clang explains but doesn't offer.
function forAddress(problem: Problem, { doc, id, source }: Part) {
  const [, wanted, given] =
    /^format specifies type '(.+) \*' but the argument has type '([^'*]+)'/.exec(
      problem.message,
    ) ?? [];
  if (!wanted || wanted !== given) return;
  const at = offsetAt(source, problem.line, problem.col);
  const name = at !== undefined && /^[A-Za-z_]\w*/.exec(source.slice(at))?.[0];
  if (at === undefined || !name) return;
  return {
    label: t("Change {before} to {after}", { before: name, after: "&" + name }),
    doc: doc.id,
    part: id,
    source,
    changes: [{ from: at, to: at, insert: "&" }],
  };
}

/** Adds what can be done about each problem of the program `root`. */
export function withFixes(problems: Problem[], root: Doc, files: Doc[]) {
  const result: Problem[] = [];
  let main: Problem | undefined;
  for (const { suggestions = [], ...problem } of problems) {
    const found = suggestions.flatMap((s) => fromClang(s, root, files) ?? []);
    if (problem.severity !== "note") {
      const part = partOf(problem.file, root, files);
      const own = part && [
        forAddress(problem, part),
        forHeader(problem, part, files),
      ];
      found.push(...(own ?? []).filter((fix) => fix !== undefined));
      main = problem;
    }
    // The notes below a problem offer more choices for it. The last one is the
    // likeliest: "==" comes after the advice to put "=" in parentheses.
    if (found.length && main) main.fixes = [...found, ...(main.fixes ?? [])];
    result.push(problem);
  }
  return result;
}

const startsOf = (lines: string[]) => {
  let at = 0;
  return lines.map((line) => (at += line.length + 1) - line.length - 1);
};
/**
 * The text with a fix in it, or nothing if its lines changed since. The user can
 * go on writing elsewhere, and choose the next fix right after this one.
 */
export function fixed(current: string, { source, changes }: Fix) {
  if (current === source) return applyChanges(source, changes);
  const before = source.split("\n");
  const after = current.split("\n");
  const starts = startsOf(before);
  const newStarts = startsOf(after);
  const match = matchItems(before, after);
  const lineOf = (offset: number) =>
    starts.findLastIndex((start) => start <= offset);
  function moved(offset: number) {
    const line = lineOf(offset);
    if (match[line] >= 0) return newStarts[match[line]] + offset - starts[line];
  }
  const now: Change[] = [];
  for (const { from, to, insert } of changes) {
    let start = moved(from);
    // A new line only needs one of its neighbors.
    const line = lineOf(from);
    if (start === undefined && from === to && insert.endsWith("\n"))
      if (from === starts[line] && match[line - 1] >= 0)
        start = newStarts[match[line - 1] + 1];
    const end = from === to ? start : moved(to);
    if (start === undefined || end === undefined || end - start !== to - from)
      return;
    now.push({ from: start, to: end, insert });
  }
  return applyChanges(current, now);
}
