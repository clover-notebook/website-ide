import type { Doc, Workspace } from "./model.ts";
import { withCells } from "./workspace.ts";

export type Query = {
  text: string;
  matchCase: boolean;
  wholeWord: boolean;
  // The text is a regular expression.
  pattern: boolean;
};
/** A place in a file or in a cell of a notebook. */
export type Match = {
  key: string;
  doc: Doc;
  cell?: string;
  // Of the file or cell, counted in characters.
  from: number;
  text: string;
  // With the groups of a pattern.
  found: RegExpExecArray;
  // Both start at 1.
  line: number;
  col: number;
  // The rest of its line, for the list.
  before: string;
  after: string;
};

/** The query as a regular expression. Throws if the user's own is wrong. */
export function expressionOf(q: Query): RegExp | undefined {
  if (!q.text) return;
  let source = q.pattern
    ? q.text
    : q.text.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&");
  if (q.wholeWord)
    source = `(?<![\\p{L}\\p{N}_])(?:${source})(?![\\p{L}\\p{N}_])`;
  // The "u" flag is stricter with patterns than people expect, so only whole
  // words, which need it for letters such as é, are read with it.
  const flags = "gm" + (q.matchCase ? "" : "i");
  if (!q.wholeWord) return new RegExp(source, flags);
  try {
    return new RegExp(source, flags + "u");
  } catch {
    return new RegExp(source.replaceAll("\\p{L}\\p{N}_", "\\w"), flags);
  }
}

const partsOf = (doc: Doc) =>
  doc.bytes ? [] : (doc.cells ?? [{ id: undefined, source: doc.source }]);

function* matchesIn(source: string, expression: RegExp) {
  for (const match of source.matchAll(expression))
    // A pattern such as "x*" also fits nothing at all, everywhere.
    if (match[0]) yield match;
}

// The panel is narrow, and the match must be in view.
const shownBefore = 22;
const shownAfter = 180;

function lead(text: string) {
  const shown = text.trimStart();
  return shown.length > shownBefore ? "…" + shown.slice(-shownBefore) : shown;
}

/** The places that fit, in the order of the files, at most `limit`. */
export function findInFiles(files: Doc[], expression: RegExp, limit: number) {
  const found: Match[] = [];
  for (const doc of files)
    for (const { id: cell, source } of partsOf(doc)) {
      let line = 1,
        start = 0;
      for (const match of matchesIn(source, expression)) {
        const { index: from, 0: text } = match;
        if (found.length === limit) return { found, more: true };
        for (
          let next = source.indexOf("\n", start);
          next >= 0 && next < from;
          next = source.indexOf("\n", start)
        ) {
          start = next + 1;
          line++;
        }
        const end = source.indexOf("\n", from + text.length);
        const rest = source.slice(
          from + text.length,
          Math.min(
            end < 0 ? source.length : end,
            from + text.length + shownAfter,
          ),
        );
        found.push({
          key: `${doc.id} ${cell ?? ""} ${from}`,
          doc,
          cell,
          from,
          text,
          found: match,
          line,
          col: from - start + 1,
          before: lead(source.slice(start, from)),
          after: rest.trimEnd(),
        });
      }
    }
  return { found, more: false };
}

// "$1" and "\n" only mean something with a pattern.
const escapes: Record<string, string> = { n: "\n", t: "\t", "\\": "\\" };
/** Gives the text that takes the place of a match. */
export function replacer(q: Query, replacement: string) {
  if (!q.pattern) return () => replacement;
  const text = replacement.replace(/\\([nt\\])/g, (_, sign) => escapes[sign]);
  return (match: RegExpExecArray) =>
    text.replace(/\$(\$|&|\d{1,2}|<[^>]*>)/g, (all, name: string) => {
      if (name === "$") return "$";
      if (name === "&") return match[0];
      if (name.startsWith("<")) return match.groups?.[name.slice(1, -1)] ?? "";
      // "$12" is the first group and a 2 when there are fewer than twelve.
      const [group, rest] =
        Number(name) < match.length ? [name, ""] : [name[0], name.slice(1)];
      return Number(group) > 0 && Number(group) < match.length
        ? (match[Number(group)] ?? "") + rest
        : all;
    });
}

/**
 * Replaces what fits: everywhere, in one file, or at one place. It looks again,
 * because the files may have changed since they were listed.
 */
export function replaceInFiles(
  w: Workspace,
  q: Query,
  replacement: string,
  only: { file?: string; match?: Match } = {},
): { workspace: Workspace; count: number; files: Doc[] } {
  const expression = expressionOf(q);
  const changed: Doc[] = [];
  let count = 0;
  if (!expression) return { workspace: w, count, files: changed };
  const replace = replacer(q, replacement);
  const { match } = only;
  function edited(source: string) {
    let result = "",
      kept = 0;
    for (const found of matchesIn(source, expression!)) {
      if (match && (found.index !== match.from || found[0] !== match.text))
        continue;
      result += source.slice(kept, found.index) + replace(found);
      kept = found.index + found[0].length;
      count++;
    }
    return kept ? result + source.slice(kept) : source;
  }
  const files = w.files.map((doc) => {
    const file = match?.doc.id ?? only.file;
    if (doc.bytes || (file && doc.id !== file)) return doc;
    const before = count;
    const next = doc.cells
      ? withCells(
          doc,
          doc.cells.map((cell) => {
            if (match && match.cell !== cell.id) return cell;
            const source = edited(cell.source);
            return source === cell.source ? cell : { ...cell, source };
          }),
        )
      : { ...doc, source: edited(doc.source) };
    if (count === before) return doc;
    changed.push(next);
    return next;
  });
  return { workspace: count ? { ...w, files } : w, count, files: changed };
}
