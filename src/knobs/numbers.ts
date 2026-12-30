import type { SyntaxNode } from "@lezer/common";
import { parseC } from "../editor/cSyntax.ts";
import { parseCpp } from "../editor/cppSyntax.ts";
import type { Language } from "../language.ts";

// Finds the numbers in a program that someone can turn, and makes a version of it
// that asks for them while it runs. Then a new value needs no new build.

export type Turnable = {
  from: number;
  to: number;
  /** As it is written, without the ending. */
  digits: string;
  /** Such as "f" or "UL". */
  ending: string;
  value: number;
  type: string;
  line: number;
  /** Set for a macro that stands for just this number. */
  macro?: string;
  /**
   * Whether the program can ask for it. The others are part of the program
   * itself, such as the size of an array, so a new value needs a new build.
   */
  live: boolean;
};

const written =
  /^(\d[\d']*(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+(?:e[+-]?\d+)?)([a-z]*)$/i;

function read(text: string) {
  const [, digits, ending] = written.exec(text) ?? [];
  if (!digits) return;
  const fraction = /[.e]/i.test(digits);
  // An octal number would change its meaning with its digits.
  if (!fraction && /^0\d/.test(digits)) return;
  const value = Number(digits.replaceAll("'", ""));
  const end = ending.toLowerCase();
  const type = fraction
    ? { "": "double", f: "float", l: "long double" }[end]
    : {
        "": value > 0x7fffffff ? "long long" : "int",
        u: "unsigned",
        l: "long",
        ul: "unsigned long",
        lu: "unsigned long",
        ll: "long long",
        ull: "unsigned long long",
        llu: "unsigned long long",
      }[end];
  // A double holds no larger whole number exactly.
  if (!type || !Number.isFinite(value) || value > 2 ** 53) return;
  return { digits, ending, value, type };
}

const outside = new Set([
  "ArrayDeclarator",
  "AbstractArrayDeclarator",
  "Attribute",
  "AttributeSpecifier",
  "BitfieldClause",
  "Bitfield",
  "EnumSpecifier",
  "Enumerator",
  "StaticAssertDeclaration",
  "TemplateArgumentList",
  "StructSpecifier",
  "ClassSpecifier",
  "UnionSpecifier",
]);

/** Whether a call can stand in its place. The compiler has the last word. */
function canAsk(number: SyntaxNode, text: (node: SyntaxNode) => string) {
  for (let node = number; node.parent; node = node.parent) {
    const parent = node.parent;
    if (parent.name === "CompoundStatement" || parent.name === "LambdaBody") {
      // In a function, and not only in a list of values outside of one.
      for (let up: SyntaxNode | null = parent; up; up = up.parent)
        if (up.name === "FunctionDefinition") return true;
      return false;
    }
    if (outside.has(parent.name)) return false;
    // "case 3:" has the number before the colon, and its statements after it.
    if (
      parent.name === "CaseStatement" &&
      node.name !== "ExpressionStatement"
    ) {
      const colon = parent.getChild(":");
      if (!colon || number.from < colon.from) return false;
    }
    if (
      parent.name === "Declaration" &&
      /^\s*(?:[\w:]+\s+)*(?:static|constexpr|constinit)\b/.test(text(parent))
    )
      return false;
  }
  return false;
}

const define =
  /^(\s*#\s*define\s+([A-Za-z_]\w*)[ \t]+\(?[ \t]*[+-]?[ \t]*)([\d.][\w.']*(?:e[+-]\d+)?)[ \t]*\)?[ \t]*(?:\/[/*].*)?\s*$/i;

export function findNumbers(source: string, language: Language): Turnable[] {
  const tree = language === "c++" ? parseCpp(source) : parseC(source);
  const text = (node: SyntaxNode) => source.slice(node.from, node.to);
  const found: Turnable[] = [];
  // Where only a number that is known in advance can stand.
  let fixed = "";
  let line = 1;
  let counted = 0;
  const lineAt = (pos: number) => {
    for (; counted < pos; counted++) if (source[counted] === "\n") line++;
    return line;
  };
  tree.iterate({
    enter({ name, node, from, to }) {
      if (name === "ArrayDeclarator" || name === "EnumSpecifier")
        fixed += " " + text(node);
      if (name === "CaseStatement") fixed += " " + text(node).split(":")[0];
      if (name === "PreprocDirective") {
        const directive = text(node);
        const [, before, macro, number] = define.exec(directive) ?? [];
        const known = number && read(number);
        if (known)
          found.push({
            ...known,
            from: from + before.length,
            to: from + before.length + number.length,
            line: lineAt(from),
            macro,
            live: true,
          });
        else fixed += " " + directive;
        return false;
      }
      if (name !== "Number") return;
      const known = read(source.slice(from, to));
      if (known)
        found.push({
          ...known,
          from,
          to,
          line: lineAt(from),
          live: canAsk(node, text),
        });
    },
  });
  const words = new Set(fixed.match(/[A-Za-z_]\w*/g));
  return found.map((number) =>
    number.macro && words.has(number.macro)
      ? { ...number, live: false }
      : number,
  );
}

/** How a number looks with another value, as someone would write it. */
export function write(number: Turnable, value: number) {
  if (value === number.value) return number.digits + number.ending;
  const { digits, ending } = number;
  if (!/[.e]/i.test(digits)) return Math.round(value) + ending;
  const decimals = Math.max(
    digits.replace(/e.*/i, "").split(".")[1]?.length ?? 0,
    decimalsOf(stepOf(number)),
  );
  // Very large and small ones keep their power of ten.
  if (/e/i.test(digits)) {
    const [part, power] = value.toExponential(3).split("e");
    return `${withPoint(part)}e${Number(power)}${ending}`;
  }
  return withPoint(value.toFixed(Math.min(decimals, 12))) + ending;
}
// "2.50" becomes "2.5", and "2" becomes "2.0", which is still no whole number.
const withPoint = (text: string) =>
  text.includes(".") ? text.replace(/(\.\d+?)0+$/, "$1") : text + ".0";
const decimalsOf = (step: number) => Math.max(0, -Math.floor(Math.log10(step)));

/** How far one step of the mouse or of an arrow key goes. */
export function stepOf({ digits, value }: Turnable) {
  const whole = !/[.e]/i.test(digits);
  if (!value) return whole ? 1 : 0.1;
  const step = 10 ** (Math.floor(Math.log10(value)) - 1);
  return whole ? Math.max(1, step) : step;
}

/** The value after `steps`. A number has no sign of its own, so it ends at 0. */
export function turned(number: Turnable, start: number, steps: number) {
  const step = stepOf(number);
  const value = Math.max(0, start + steps * step);
  // Without the traces of binary fractions, as in 0.30000000000000004.
  return Math.min(Number(value.toPrecision(12)), 2 ** 53);
}

/** The source with other values, exactly as it was otherwise. */
export function withValues(
  source: string,
  numbers: Turnable[],
  values: number[],
) {
  let result = "";
  let at = 0;
  numbers.forEach((number, i) => {
    result += source.slice(at, number.from) + write(number, values[i]);
    at = number.to;
  });
  return result + source.slice(at);
}

/**
 * A program that asks for its live numbers, by their place in the list. The
 * others have their new values in the text. Lines stay where they are.
 */
export function askingSource(
  source: string,
  numbers: Turnable[],
  values: number[],
  fileName: string,
  language: Language,
) {
  const c = language === "c++" ? 'extern "C" ' : "extern ";
  let result =
    `${c}__attribute__((import_module("clover"),import_name("knob")))` +
    ` double __clover_knob(int);\n#line 1 ${JSON.stringify(fileName)}\n`;
  let at = 0;
  numbers.forEach((number, i) => {
    result +=
      source.slice(at, number.from) +
      (number.live
        ? `((${number.type})__clover_knob(${i}))`
        : write(number, values[i]));
    at = number.to;
  });
  return result + source.slice(at);
}

/**
 * The numbers after a build with calls failed at these lines. Undefined when none
 * of them can be the reason.
 */
export function withoutCalls(
  source: string,
  numbers: Turnable[],
  failed: number[],
) {
  const lines = source.split("\n");
  const text = failed.map((line) => lines[line - 1] ?? "").join("\n");
  const words = new Set(text.match(/[A-Za-z_]\w*/g));
  const next = numbers.map((number) =>
    number.live &&
    (failed.includes(number.line) || (number.macro && words.has(number.macro)))
      ? { ...number, live: false }
      : number,
  );
  return next.some((number, i) => number !== numbers[i]) ? next : undefined;
}
