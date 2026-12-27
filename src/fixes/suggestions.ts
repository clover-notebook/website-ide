import { resolvePath } from "../paths.ts";

// Clang proposes corrections, which it writes below a message when asked:
//   fix-it:"main.c":{3:12-3:12}:";"

/** Lines and columns count from 1, and columns count bytes, as Clang does. */
export type Edit = {
  line: number;
  col: number;
  endLine: number;
  endCol: number;
  text: string;
};
/** What Clang would change, all at once, in one file or cell. */
export type Suggestion = { file: string; edits: Edit[] };

const row = /^fix-it:"((?:[^"\\]|\\.)*)":\{(\d+):(\d+)-(\d+):(\d+)\}:"(.*)"$/;

const escapes: Record<string, string> = { n: "\n", t: "\t" };
function unescape(text: string) {
  if (!text.includes("\\")) return text;
  // Bytes outside of ASCII are octal numbers.
  const bytes = text.replace(/\\([0-7]{3})|\\(.)/g, (_, octal, letter) =>
    octal
      ? String.fromCharCode(parseInt(octal, 8))
      : (escapes[letter] ?? letter),
  );
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(
      Uint8Array.from(bytes, (letter) => letter.charCodeAt(0)),
    );
  } catch {
    return bytes;
  }
}

export function readSuggestion(line: string) {
  const match = row.exec(line);
  if (!match) return;
  const [, file, ...rest] = match;
  const [start, col, end, endCol] = rest.map(Number);
  return {
    file: resolvePath(unescape(file)),
    edit: { line: start, col, endLine: end, endCol, text: unescape(match[6]) },
  };
}

/**
 * Clang counts the lines of a suggestion without looking at #line, which gives
 * every cell of a notebook its own lines. This says which line one really is.
 */
export function lineCounter(code: string) {
  const lines: number[] = [];
  let next = 1;
  for (const row of code.split("\n")) {
    lines.push(next++);
    const set = /^\s*#\s*line\s+(\d+)/.exec(row);
    if (set) next = Number(set[1]);
  }
  return (line: number) => lines[line - 1] ?? line;
}
