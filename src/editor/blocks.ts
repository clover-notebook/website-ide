// Finds everything with braces in C and C++ code, such as functions, classes and
// loops. It reads the text without a parser, so unfinished code and macros don't
// confuse it. The desktop app does the same (blocks in crates/app/src/brackets.rs).

/** The line to show for a block, and the one of its last brace, both from 1. */
export type Block = { first: number; last: number };

type Part = { from: number; to: number };

const isWord = (character: string | undefined) =>
  character !== undefined && /[\w\u0080-\uffff]/.test(character);
const closing: Record<string, string> = { "(": ")", "[": "]", "{": "}" };

function wordBefore(source: string, at: number) {
  let from = at;
  while (from > 0 && isWord(source[from - 1])) from--;
  return source.slice(from, at);
}

/** The end of the comment, text or character that starts here, if one does. */
function endOfQuoted(source: string, at: number): number | undefined {
  const until = (mark: string, from: number, length = mark.length) => {
    const found = source.indexOf(mark, from);
    return found < 0 ? source.length : found + length;
  };
  const quote = source[at];
  if (quote === "/") {
    if (source[at + 1] === "/") return until("\n", at, 0);
    if (source[at + 1] === "*") return until("*/", at + 2);
    return;
  }
  if (quote !== '"' && quote !== "'") return;
  const before = wordBefore(source, at);
  // As in 1'000'000.
  if (quote === "'" && !["", "L", "u", "U", "u8"].includes(before)) return;
  if (quote === '"' && before.endsWith("R")) {
    const mark = /^"([^()\\\s]{0,16})\(/.exec(source.slice(at, at + 18));
    if (mark) return until(`)${mark[1]}"`, at);
  }
  for (let end = at + 1; end < source.length; end++) {
    if (source[end] === "\\") end++;
    // It was never closed.
    else if (source[end] === "\n") return end;
    else if (source[end] === quote) return end + 1;
  }
  return source.length;
}

function read(source: string) {
  const braces: Part[] = [];
  // Where each comment, text and pair of parentheses starts, by its end.
  const parts = new Map<number, number>();
  const open: number[] = [];
  const marks = /[/"'()[\]{}]/g;
  for (let mark; (mark = marks.exec(source));) {
    const at = mark.index;
    const character = source[at];
    const end = endOfQuoted(source, at);
    if (end !== undefined) {
      parts.set(end, at);
      marks.lastIndex = end;
    } else if (closing[character]) open.push(at);
    else if (")]}".includes(character)) {
      // One that was never closed doesn't confuse those around it. But a brace
      // isn't given up for a wrong parenthesis.
      let place = open.length - 1;
      while (place >= 0 && closing[source[open[place]]] !== character)
        place =
          character !== "}" && source[open[place]] === "{" ? -1 : place - 1;
      if (place < 0) continue;
      const from = open[place];
      open.length = place;
      if (character === "}") braces.push({ from, to: at });
      else parts.set(at + 1, from);
    }
  }
  return { braces, parts };
}

// Lines that end before a statement without a sign of it: orders of the
// preprocessor and labels, such as "public:" and "case 1:".
const standsAlone =
  /^\s*(?:#|(?:case\b.*|\w+(?:\s+slots)?)\s*:\s*(?:\/[/*].*)?$)/;

/** Where the statement starts whose block starts at `brace`. */
function startOfStatement(
  source: string,
  brace: number,
  parts: Map<number, number>,
) {
  let at = brace,
    start = brace;
  while (at > 0) {
    const before = parts.get(at);
    if (before !== undefined) {
      at = before;
      // A comment above a function isn't its first line.
      if (source[at] !== "/") start = at;
      continue;
    }
    const character = source[--at];
    if (";{}([,".includes(character)) break;
    if (character === "\n") {
      const line = source.slice(source.lastIndexOf("\n", at - 1) + 1, at);
      if (standsAlone.test(line)) break;
    } else if (!/\s/.test(character)) start = at;
  }
  return start;
}

/** The outer ones come first. A block in one line is left out. */
export function blocksIn(source: string): Block[] {
  const { braces, parts } = read(source);
  const starts = [0];
  for (let at = -1; (at = source.indexOf("\n", at + 1)) >= 0;)
    starts.push(at + 1);
  const lineOf = (at: number) => {
    let low = 0,
      high = starts.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (starts[middle] <= at) low = middle + 1;
      else high = middle;
    }
    return low;
  };
  const found = braces.map(({ from, to }) => {
    const start = startOfStatement(source, from, parts);
    const words = source.slice(start, from);
    // The name of a function says more than the "template <…>" or the type that
    // some people write in the line above it.
    const template = /^template\s*<[^]*?>\s*/.exec(words)?.[0].length ?? 0;
    const parenthesis = words.indexOf("(", template);
    return {
      first: lineOf(start + (parenthesis < 0 ? template : parenthesis)),
      last: lineOf(to),
    };
  });
  return found
    .filter(({ first, last }) => first < last)
    .sort((a, b) => a.first - b.first || b.last - a.last)
    .filter(({ first }, i, all) => first !== all[i - 1]?.first);
}

/** How many blocks a line is inside of. */
export const depthOf = (blocks: Block[], line: number) =>
  blocks.filter(({ first, last }) => first < line && line <= last).length;

/** What the editor shows: where a line is, from the top of what is seen. */
export type Lines = {
  height: number;
  at: (y: number) => number | undefined;
  top: (line: number) => number;
  bottom: (line: number) => number;
};

/**
 * The first lines to keep at the top, each with its place there. A line stays where
 * it was about to leave, and the last line of its block pushes it out.
 */
export function linesToKeep(blocks: Block[], lines: Lines, most: number) {
  const kept: { line: number; top: number }[] = [];
  let around: Block = { first: 0, last: Infinity };
  while (kept.length < most) {
    const y = kept.length * lines.height;
    const line = lines.at(y);
    if (line === undefined) break;
    const here = blocks.filter(
      ({ first, last }) =>
        first > around.first &&
        last <= around.last &&
        line <= last &&
        // Half a pixel is only rounding.
        (first < line || (first === line && lines.top(line) < y - 0.5)),
    );
    // "} else {" ends one block and starts the next, which takes its place.
    const next = here.find(({ last }) => last > line) ?? here[0];
    if (!next) break;
    kept.push({
      line: next.first,
      top: Math.min(y, lines.bottom(next.last) - lines.height),
    });
    around = next;
  }
  return kept;
}
