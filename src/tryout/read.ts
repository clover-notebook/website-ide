import type { SyntaxNode } from "@lezer/common";
import { functionsIn, type FunctionNode } from "../editor/functions.ts";
import { includedNames } from "../editor/expand.ts";
import { t } from "../i18n/translate.ts";
import { isCodeFile, isHeader, languageOf } from "../language.ts";
import type { Doc } from "../model.ts";
import { resolveInclude } from "../paths.ts";
import { includeFolders } from "../project/projectOptions.ts";
import {
  numberIn,
  parse,
  readDeclarator,
  shapeOf,
  textOf,
  typeIn,
  typesIn,
  type Shape,
} from "./shapes.ts";

export type Parameter = {
  name: string;
  shape: Shape;
  /** The function gets its address, so it can change it. */
  address: boolean;
  reference: boolean;
};
/** A number that the function compares something with. */
export type Comparison = { path: string; sign: string; number: number };
export type TryFunction = {
  name: string;
  /** With its namespaces, as it can be called. */
  fullName: string;
  namespaces: string[];
  parameters: Parameter[];
  /** What it answers. Nothing for void. */
  answer?: Shape;
  /** The answer is an address of it. */
  answerAddress: boolean;
  comparisons: Comparison[];
};
/** The function, or what to tell somebody who wants to try it. */
export type Reading = { fn: TryFunction } | { problem: string };

/** More lines than this would be a form and not a trial. */
export const mostLines = 24;

/** The text of a file and of all headers of the workspace that it reaches. */
function sourcesOf(file: Doc, files: Doc[]) {
  const found = [file];
  const folders = includeFolders(files, file.name);
  const headers = new Map(
    files.filter(({ name }) => isHeader(name)).map((doc) => [doc.name, doc]),
  );
  for (const doc of found)
    for (const name of includedNames(doc)) {
      const header = resolveInclude(headers, doc.name, name, folders);
      if (header && !found.includes(header)) found.push(header);
    }
  return found.map(({ source }) => source);
}

function around(node: SyntaxNode, name: RegExp) {
  for (let up = node.parent; up; up = up.parent)
    if (name.test(up.name)) return up;
}

const defined = (file: Doc) =>
  functionsIn(parse(file.source, languageOf(file) === "c++"), file.source);

/** The name of the function that is called or defined here. */
function calledAt(source: string, offset: number) {
  const before = /[A-Za-z_]\w*$|$/.exec(source.slice(0, offset))![0];
  const after = /^\w*/.exec(source.slice(offset))![0];
  const start = offset - before.length;
  // One of an object isn't a function that can be tried.
  if (/(\.|->)\s*$/.test(source.slice(0, start))) return;
  return /^\s*\(/.test(source.slice(offset + after.length))
    ? before + after
    : undefined;
}

/**
 * The function that is called at the caret, also when it is in another file, or
 * else the one that the caret is in.
 */
export function functionAt(
  file: Doc,
  files: Doc[],
  offset: number,
): { file: Doc; reading: Reading } {
  const own = defined(file);
  const name = calledAt(file.source, offset);
  const inside = own.find(
    ({ definition: { from, to } }) => from <= offset && offset <= to,
  );
  if (name && !(inside && inside.id.from <= offset && offset <= inside.id.to)) {
    const others = files.filter(
      (doc) =>
        doc.id !== file.id &&
        !doc.cells &&
        isCodeFile(doc.name) &&
        doc.source.includes(name),
    );
    for (const doc of [file, ...others]) {
      const called = (doc === file ? own : defined(doc)).find(
        ({ id, body }) => body && textOf(id, doc.source) === name,
      );
      if (called)
        return {
          file: doc,
          reading: readFunction(called, doc, files, languageOf(doc) === "c++"),
        };
    }
  }
  return {
    file,
    reading: inside
      ? readFunction(inside, file, files, languageOf(file) === "c++")
      : { problem: t("Put the cursor inside of a function first.") },
  };
}

/** The same function after its file changed. Overloads differ in their names. */
export function functionNamed(
  file: Doc,
  files: Doc[],
  name: string,
  parameters: string[] = [],
): Reading {
  const cpp = languageOf(file) === "c++";
  const readings = functionsIn(parse(file.source, cpp), file.source)
    .filter(
      (node) =>
        node.body && textOf(node.id, file.source) === name.split("::").pop(),
    )
    .map((node) => readFunction(node, file, files, cpp))
    .filter(
      (reading) =>
        !("fn" in reading) ||
        !name.includes("::") ||
        reading.fn.fullName === name,
    );
  const same = readings.find(
    (reading) =>
      "fn" in reading &&
      reading.fn.parameters.map((one) => one.name).join() === parameters.join(),
  );
  return (
    same ??
    readings[0] ?? {
      problem: t("This function has another name now, or it is gone."),
    }
  );
}

function readFunction(
  node: FunctionNode,
  file: Doc,
  files: Doc[],
  cpp: boolean,
): Reading {
  const { source } = file;
  const { definition, declarator } = node;
  const name = textOf(node.id, source);
  if (node.name === "main")
    return {
      problem: t("The main function is the whole program. Choose Run for it."),
    };
  if (around(definition, /^TemplateDeclaration$/))
    return {
      problem: t("A template is no function yet. Try a function that uses it."),
    };
  const type = typeIn(definition);
  const spaces: string[] = [];
  for (let up = definition.parent; up; up = up.parent)
    if (up.name === "NamespaceDefinition") {
      const own = up.getChildren("Identifier").map((id) => textOf(id, source));
      if (own.length) spaces.unshift(own.join("::"));
    }
  const written = textOf(declarator, source).split("(")[0].trim();
  const scope = written.includes("::")
    ? written.slice(0, written.lastIndexOf("::"))
    : "";
  const types = typesIn(sourcesOf(file, files), cpp);
  if (
    around(definition, /^(Class|Struct|Union)Specifier$/) ||
    !type ||
    types.has(`struct ${scope.split("::").pop()}`)
  )
    return {
      problem: t(
        "A function of a class needs an object, so it can't be tried alone.",
      ),
    };

  const parameters: Parameter[] = [];
  const list = declarator.getChild("ParameterList");
  const anyNumber = t(
    "A function that takes any number of values can't be tried yet.",
  );
  if (list && /\.\.\.\s*\)$/.test(textOf(list, source)))
    return { problem: anyNumber };
  for (let part = list?.firstChild; part; part = part.nextSibling) {
    if (/^(\(|\)|,|.*Comment)$/.test(part.name)) continue;
    const kind = typeIn(part);
    const whole = textOf(part, source).replace(/\s+/g, " ");
    if (whole === "void") continue;
    if (!/^(Optional)?ParameterDeclaration$/.test(part.name) || !kind)
      return {
        problem: anyNumber,
      };
    const found = readDeclarator(after(kind), source);
    const shape = shapeOf(kind, source, types, {
      stars: found.stars,
      arrays: found.arrays,
    });
    if (found.other || shape.kind === "other")
      return {
        problem: t(
          "Nobody can type a value for {parameter}, so this function can't be tried yet.",
          { parameter: whole },
        ),
      };
    parameters.push({
      name: found.name || `#${parameters.length + 1}`,
      // An array in the brackets of a function is a pointer.
      shape: "fixed" in shape ? { ...shape, fixed: false } : shape,
      address: found.stars + found.arrays > 0 || pointsAway(shape),
      reference: found.reference,
    });
  }
  if (linesOf(parameters).length > mostLines)
    return {
      problem: t(
        "This function takes more than {count} values, which is too much to type.",
        { count: mostLines },
      ),
    };
  let stars = 0;
  for (
    let up = declarator.parent;
    up && up.from >= definition.from && up !== definition.parent;
    up = up.parent
  )
    if (up.name === "PointerDeclarator") stars++;
  const nothing = !stars && textOf(type, source) === "void";
  const answer = nothing
    ? undefined
    : shapeOf(type, source, types, { stars, arrays: 0 });
  return {
    fn: {
      name,
      fullName: [...spaces, written].join("::"),
      namespaces: spaces.map((_, i) => spaces.slice(0, i + 1).join("::")),
      parameters,
      answer,
      answerAddress: !!answer && pointsAway(answer),
      comparisons: node.body ? comparisonsIn(node.body, source) : [],
    },
  };
}

/** From `typedef struct point *Point`, or a text of C. */
const pointsAway = (shape: Shape) =>
  shape.kind === "text"
    ? !shape.object
    : shape.kind === "structure"
      ? !!shape.pointer
      : shape.kind === "list" && !shape.vector;

function after(type: SyntaxNode) {
  for (let at = type.nextSibling; at; at = at.nextSibling)
    if (/(Declarator|Identifier)$/.test(at.name)) return at;
  return null;
}

/** One thing to type. */
export type Line = {
  /** As in the code: `p.center.x`. */
  path: string;
  shape: Exclude<Shape, { kind: "structure" | "other" }>;
};
export function linesOf(parameters: { name: string; shape: Shape }[]): Line[] {
  return parameters.flatMap(({ name, shape }): Line[] =>
    shape.kind === "structure"
      ? linesOf(
          shape.fields.map((field) => ({
            name: `${name}.${field.name}`,
            shape: field.shape,
          })),
        )
      : shape.kind === "other"
        ? []
        : [{ path: name, shape }],
  );
}

function comparisonsIn(body: SyntaxNode, source: string) {
  const found: Comparison[] = [];
  const read = (node: SyntaxNode) =>
    textOf(node, source).replace(/\s+/g, "").replace(/->/g, ".");
  const add = (path: string, sign: string, written: string) => {
    const number = numberIn(written);
    if (number !== undefined && /^[\w.]+$/.test(path))
      found.push({ path, sign, number });
  };
  body.cursor().iterate(({ name, node }) => {
    if (name === "BinaryExpression") {
      const sign = node.getChild("CompareOp");
      const { firstChild: left, lastChild: right } = node;
      if (!sign || !left || !right) return;
      const written = textOf(sign, source);
      add(read(left), written, textOf(right, source));
      const turned = { "<": ">", ">": "<", "<=": ">=", ">=": "<=" }[written];
      add(read(right), turned ?? written, textOf(left, source));
    } else if (name === "CaseStatement") {
      const choice = around(node, /^SwitchStatement$/);
      const value = choice?.getChild("ConditionClause");
      const label = node.firstChild?.nextSibling;
      if (value && label)
        add(read(value).slice(1, -1), "==", textOf(label, source));
    }
  });
  return found;
}
