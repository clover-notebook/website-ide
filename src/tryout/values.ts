import { answerMark } from "./support.ts";
import type { Shape } from "./shapes.ts";
import type { Line } from "./read.ts";
import { numberIn } from "./shapes.ts";

/** What a person gives for one line: as typed, but certain to be readable. */
export type Given =
  | { kind: "number"; text: string; value: number }
  | { kind: "text"; text: string }
  | { kind: "list"; items: string[] };

export type Value =
  | { kind: "nothing" | "null" | "pointer" | "other" }
  | { kind: "number"; text: string; value: number; real: boolean }
  | { kind: "truth"; value: number }
  | { kind: "letter"; value: number }
  | { kind: "text"; text: string }
  | { kind: "list"; items: Value[] }
  | { kind: "structure"; fields: [string, Value][] }
  | { kind: "threw"; text: string };

export type Answer = {
  /** What the function printed itself. */
  printed: string;
  result: Value;
  /** What is behind each pointer afterwards, in the order of the parameters. */
  changed: Value[];
};

function readNumber(written: string) {
  const text = written.trim().replace(/^\+/, "");
  const value = numberIn(text);
  if (value === undefined) return;
  // Whole numbers keep all their digits, which a number here can't.
  return {
    text: /^-?(0|[1-9]\d*)$/.test(text) ? text : numberText(value),
    value,
  };
}
export const numberText = (value: number) => String(value + 0);

/** What someone typed, if it fits. */
export function readGiven(
  shape: Line["shape"],
  written: string,
): Given | undefined {
  if (shape.kind === "text") return { kind: "text", text: written };
  if (shape.kind === "number") {
    const read = readNumber(written);
    return read && { kind: "number", ...read };
  }
  const items: string[] = [];
  for (const word of written.replace(/[{}]/g, " ").split(/[\s,;]+/)) {
    if (!word) continue;
    const read = readNumber(word);
    if (!read) return;
    items.push(read.text);
  }
  return { kind: "list", items };
}

const hex = (text: string) =>
  [...new TextEncoder().encode(text)]
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");

/** The line of input that asks for these calls. */
export function writeCalls(calls: Given[][]) {
  const words = [String(calls.length)];
  for (const given of calls.flat())
    if (given.kind === "number") words.push(given.text);
    else if (given.kind === "text") words.push("x" + hex(given.text));
    else words.push(String(given.items.length), ...given.items);
  return words.join(" ") + " ";
}

function unhex(text: string) {
  const bytes = text.match(/../g)?.map((pair) => parseInt(pair, 16)) ?? [];
  return new TextDecoder().decode(new Uint8Array(bytes));
}

/** Reads what the program says between two marks. */
export function readAnswer(printed: string, words: string): Answer {
  let at = 0;
  const until = (end: RegExp) => {
    const from = at;
    while (at < words.length && !end.test(words[at])) at++;
    return words.slice(from, at);
  };
  function value(): Value {
    const sign = words[at++];
    switch (sign) {
      case "v":
        return { kind: "nothing" };
      case "0":
        return { kind: "null" };
      case "p":
        return { kind: "pointer" };
      case "r":
      case "i": {
        const text = until(/[,\t}\]]/);
        const number = /nan/.test(text)
          ? NaN
          : /inf/.test(text)
            ? text.startsWith("-")
              ? -Infinity
              : Infinity
            : Number(text);
        return { kind: "number", text, value: number, real: sign === "r" };
      }
      case "b":
        return { kind: "truth", value: Number(until(/[,\t}\]]/)) ? 1 : 0 };
      case "c":
        return { kind: "letter", value: Number(until(/[,\t}\]]/)) };
      case "t":
        return { kind: "text", text: unhex(until(/[,\t}\]]/)) };
      case "x":
        return { kind: "threw", text: unhex(until(/[,\t}\]]/)) };
      case "[": {
        const items: Value[] = [];
        while (at < words.length && words[at] !== "]") {
          items.push(value());
          at++;
        }
        at++;
        return { kind: "list", items };
      }
      case "{": {
        const fields: [string, Value][] = [];
        while (at < words.length && words[at] !== "}") {
          const name = until(/=/);
          at++;
          fields.push([name, value()]);
          at++;
        }
        at++;
        return { kind: "structure", fields };
      }
      default:
        return { kind: "other" };
    }
  }
  const result = value();
  const changed: Value[] = [];
  while (words[at] === "\t") {
    at++;
    changed.push(value());
  }
  return { printed, result, changed };
}

/** The answers that arrived so far, and the text after them. */
export function takeAnswers(text: string) {
  const parts = text.split(answerMark);
  const answers: Answer[] = [];
  while (parts.length > 2)
    answers.push(readAnswer(parts.shift()!, parts.shift()!));
  return { answers, rest: parts.join(answerMark) };
}

/** For a graph. */
export const numberOf = (value: Value | undefined) =>
  value?.kind === "number" ||
  value?.kind === "truth" ||
  value?.kind === "letter"
    ? value.value
    : undefined;

/** Everything in an answer with a line of its own, by its path inside of it. */
export function partsOf(
  value: Value,
  shape: Shape | undefined,
  path = "",
): { path: string; value: Value; shape?: Shape }[] {
  if (value.kind !== "structure") return [{ path, value, shape }];
  return value.fields.flatMap(([name, inner], i) =>
    partsOf(
      inner,
      shape?.kind === "structure" ? shape.fields[i]?.shape : undefined,
      path ? `${path}.${name}` : name,
    ),
  );
}

export function partAt(value: Value | undefined, path: string) {
  let at = value;
  if (path)
    for (const name of path.split("."))
      at =
        at?.kind === "structure"
          ? at.fields.find(([field]) => field === name)?.[1]
          : undefined;
  return at;
}

/** Short enough to read, and as it would stand in code. */
export function realText(value: number) {
  const size = Math.abs(value);
  if (!Number.isFinite(value) || size === 0)
    return String(value + 0).toLowerCase();
  return size >= 1e-4 && size < 1e12
    ? String(Number(value.toFixed(6)))
    : value.toExponential(4).replace(/\.?0+e/, "e");
}
/** As code would have it. */
export function valueText(value: Value, shape?: Shape): string {
  switch (value.kind) {
    case "number": {
      const choice =
        shape?.kind === "number" &&
        shape.choices?.find((it) => it.value === value.value);
      return choice
        ? choice.name
        : value.real
          ? realText(value.value)
          : value.text;
    }
    case "truth":
      return value.value ? "true" : "false";
    case "letter":
      return value.value > 32 && value.value < 127
        ? `'${String.fromCharCode(value.value)}' (${value.value})`
        : String(value.value);
    case "text":
      return JSON.stringify(value.text);
    case "null":
      return "NULL";
    case "list":
      return `{${value.items.map((item) => valueText(item, shape?.kind === "list" ? shape.element : undefined)).join(", ")}}`;
    case "structure":
      return `{${value.fields
        .map(
          ([name, inner], i) =>
            `${name} = ${valueText(inner, shape?.kind === "structure" ? shape.fields[i]?.shape : undefined)}`,
        )
        .join(", ")}}`;
    default:
      return "";
  }
}

/** What to begin with, so that the first call already says something. */
export function beginning(lines: Line[], index: number): string {
  const { path, shape } = lines[index];
  if (shape.kind === "text") return "hello";
  if (shape.kind === "list") return "5, 2, 8, 1, 9, 3";
  if (shape.choices) return String(shape.choices[0].value);
  if (shape.truth) return "1";
  const hasList = lines
    .slice(0, index)
    .some((line) => line.shape.kind === "list");
  if (hasList && !shape.real)
    return /(last|right|high|hi|end)$/i.test(path)
      ? "5"
      : /(first|left|low|lo|start)$/i.test(path)
        ? "0"
        : "6";
  return shape.real ? "1.5" : "5";
}
