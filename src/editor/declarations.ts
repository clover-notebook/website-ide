import { cppLanguage } from "@codemirror/lang-cpp";
import type { SyntaxNode } from "@lezer/common";
import { readableCpp } from "./cppSyntax.ts";
import { readableC } from "./cSyntax.ts";
import { declaredName } from "./signatures.ts";

export type DeclarationKind =
  "function" | "type" | "macro" | "variable" | "field" | "constant";
/** One place where a source declares a name. */
export type Declaration = {
  name: string;
  kind: DeclarationKind;
  // Where the name is.
  at: number;
  // The declaration around it, which a comment can describe.
  from: number;
  to: number;
  // Where the text to show ends, which leaves out the body of a function.
  shown: number;
  // Whether it declares other names too, as in "int width, height;".
  shared: boolean;
  // The block or function outside of which the name means nothing.
  scope?: { from: number; to: number };
  // The structure or class of a field, or the type of a constant.
  owner?: string;
  // Of a constant whose number is written or follows from those before.
  number?: number;
};

const typeSpecifiers = /^(Struct|Union|Class|Enum)Specifier$/;
const blocks =
  /^(CompoundStatement|ForStatement|ForRangeLoop|IfStatement|WhileStatement|SwitchStatement|LambdaExpression|FunctionDefinition|TryStatement|CatchClause)$/;

function scopeOf(node: SyntaxNode) {
  for (let up = node.parent; up; up = up.parent) {
    if (!blocks.test(up.name)) continue;
    // The braces of a namespace and of extern "C" hide nothing.
    if (
      /^(NamespaceDefinition|LinkageSpecification)$/.test(up.parent?.name ?? "")
    )
      continue;
    return { from: up.from, to: up.to };
  }
}

const cached = new Map<string, Declaration[]>();
// Enough for the headers of a program, which rarely change.
const keptSources = 60;

export function declarationsIn(source: string, cpp: boolean): Declaration[] {
  const key = (cpp ? "+" : " ") + source;
  let found = cached.get(key);
  // The one used last is kept longest.
  cached.delete(key);
  found ??= read(source, cpp);
  cached.set(key, found);
  if (cached.size > keptSources) cached.delete(cached.keys().next().value!);
  return found;
}

function read(source: string, cpp: boolean): Declaration[] {
  const found: Declaration[] = [];
  const text = (node: SyntaxNode) => source.slice(node.from, node.to);
  const tree = cppLanguage.parser.parse(
    cpp ? readableCpp(source) : readableC(source),
  );

  function add(
    id: SyntaxNode | null | undefined,
    kind: DeclarationKind,
    around: SyntaxNode,
    more: Partial<Declaration> = {},
  ) {
    if (!id) return;
    found.push({
      name: text(id),
      kind,
      at: id.from,
      from: around.from,
      to: around.to,
      shown: around.to,
      shared: false,
      ...more,
    });
  }
  // "template <class T>" belongs to what follows it.
  const whole = (node: SyntaxNode) =>
    node.parent?.name === "TemplateDeclaration" ? node.parent : node;

  function declarators(node: SyntaxNode, field: boolean) {
    const names: { id: SyntaxNode; declarator: SyntaxNode }[] = [];
    let isType = true;
    for (let child = node.firstChild; child; child = child.nextSibling) {
      const isName = child.name === (field ? "FieldIdentifier" : "Identifier");
      if (!isName && !child.name.endsWith("Declarator")) continue;
      isType = false;
      for (const id of namesOf(child, field))
        names.push({ id, declarator: child });
    }
    if (isType) return;
    const scope = field ? undefined : scopeOf(node);
    const record = field ? node.parent?.parent : undefined;
    const owner = record?.getChild("TypeIdentifier");
    for (const { id, declarator } of names)
      add(
        id,
        isFunction(declarator) ? "function" : field ? "field" : "variable",
        whole(node),
        {
          shared: names.length > 1,
          scope,
          owner: owner ? text(owner) : undefined,
        },
      );
  }

  tree.iterate({
    enter({ name, node }) {
      if (typeSpecifiers.test(name)) {
        if (!node.lastChild?.name.endsWith("List")) return;
        const around = /^(Declaration|TypeDefinition)$/.test(
          node.parent?.name ?? "",
        )
          ? node.parent!
          : node;
        add(node.getChild("TypeIdentifier"), "type", whole(around), {
          scope: scopeOf(node),
        });
        return;
      }
      switch (name) {
        case "TypeDefinition":
          for (let child = node.firstChild; child; child = child.nextSibling) {
            if (child.prevSibling?.name === "typedef") continue;
            if (/Declarator$|^TypeIdentifier$/.test(child.name))
              add(declaredName(child, "TypeIdentifier"), "type", node, {
                scope: scopeOf(node),
              });
          }
          return;
        case "AliasDeclaration":
          return add(node.getChild("TypeIdentifier"), "type", whole(node), {
            scope: scopeOf(node),
          });
        case "EnumeratorList": {
          const owner = node.parent?.getChild("TypeIdentifier");
          let number: number | undefined = -1;
          for (const value of node.getChildren("Enumerator")) {
            const [id, written] = [
              value.firstChild,
              value.firstChild?.nextSibling,
            ];
            if (written) {
              const literal = text(value).replace(/^\w+\s*=\s*/, "");
              number = /^-?(0x[\da-f]+|0b[01]+|\d+)$/i.test(literal)
                ? numberOf(literal)
                : undefined;
            } else if (number !== undefined) number++;
            add(id, "constant", value, {
              number,
              owner: owner ? text(owner) : undefined,
              scope: scopeOf(node),
            });
          }
          return;
        }
        case "FunctionDefinition": {
          const body = node.getChild("CompoundStatement");
          for (let child = node.firstChild; child; child = child.nextSibling) {
            if (!child.name.endsWith("Declarator")) continue;
            const start = body ?? node.getChild("FieldInitializerList");
            const [id] = [...namesOf(child, false), ...namesOf(child, true)];
            const member = node.parent?.name === "FieldDeclarationList";
            const owner =
              member && node.parent?.parent?.getChild("TypeIdentifier");
            add(id, "function", whole(node), {
              shown:
                node.getChild("FieldInitializerList")?.from ??
                start?.from ??
                node.to,
              owner: owner ? text(owner) : undefined,
            });
            return;
          }
          return;
        }
        case "FieldDeclaration":
          return declarators(node, true);
        case "Declaration":
          return declarators(node, false);
        case "ParameterDeclaration":
        case "OptionalParameterDeclaration":
          // Only those of a function with a body can be used anywhere.
          return add(declaredName(node), "variable", node, {
            scope: scopeOf(node) ?? { from: node.from, to: node.to },
          });
        case "ForRangeLoop": {
          const end = node.getChild("CompoundStatement")?.from ?? node.to;
          for (let child = node.firstChild; child; child = child.nextSibling)
            if (
              child.name.endsWith("Declarator") ||
              (child.name === "Identifier" && child.prevSibling?.name !== ":")
            ) {
              for (const id of namesOf(child, false))
                add(id, "variable", node, {
                  shown: end,
                  shared: true,
                  scope: { from: node.from, to: node.to },
                });
              return;
            }
        }
      }
    },
  });

  // The parser takes the rest of the line as one piece of text.
  for (const match of source.matchAll(
    /^[ \t]*#[ \t]*define[ \t]+(\w+)(?:[^\n\\]|\\[^])*/gm,
  )) {
    const at =
      match.index + match[0].indexOf(match[1], match[0].indexOf("define") + 6);
    const to =
      match.index +
      match[0].replace(/\s*(\/\/.*|\/\*[^*]*\*\/\s*)?$/, "").length;
    found.push({
      name: match[1],
      kind: "macro",
      at,
      from: match.index,
      to,
      shown: to,
      shared: false,
    });
  }
  return found;
}

const numberOf = (literal: string) =>
  literal.startsWith("-")
    ? -Number(literal.slice(1))
    : /^0\d/.test(literal)
      ? parseInt(literal, 8)
      : Number(literal);

// "auto [key, value]" declares two.
function namesOf(node: SyntaxNode, field: boolean): SyntaxNode[] {
  const kind = field ? "FieldIdentifier" : "Identifier";
  if (node.name === kind) return [node];
  if (node.name === "StructuredBindingDeclarator")
    return node.getChildren(kind);
  for (let child = node.firstChild; child; child = child.nextSibling) {
    if (child.name === "ScopedIdentifier") {
      const last = child.lastChild;
      return last && last.name === "Identifier" ? [last] : [];
    }
    if (child.name !== kind && !child.name.endsWith("Declarator")) continue;
    const names = namesOf(child, field);
    if (names.length) return names;
  }
  return [];
}

// "int area(int);" and "int *copy(int);" declare a function. A variable that
// points to one has its name in parentheses.
function isFunction(node: SyntaxNode): boolean {
  if (node.name === "FunctionDeclarator")
    return node.firstChild?.name !== "ParenthesizedDeclarator";
  for (let child = node.firstChild; child; child = child.nextSibling)
    if (child.name.endsWith("Declarator")) return isFunction(child);
  return false;
}

/** The comment right above a declaration, or behind it on the same line. */
export function commentOf(source: string, { from, to }: Declaration) {
  // A comma or a semicolon can follow. Clang reads "///<" there too.
  const behind =
    /^[ \t]*[,;]?[ \t]*(\/\/[^\n]*(?:\n[ \t]*\/\/[/!]?<[^\n]*)*|\/\*[^]*?\*\/)/.exec(
      source.slice(to, to + 4000),
    );
  const lineStart = source.lastIndexOf("\n", from - 1) + 1;
  // Something else before it on this line is what a comment above is about.
  if (!source.slice(lineStart, from).trim()) {
    const above = source.slice(Math.max(0, lineStart - 6000), lineStart);
    const block = /(?:^|\n)[ \t]*(\/\*(?:(?!\*\/)[^])*\*\/)[ \t]*\n$/.exec(
      above,
    );
    if (block) return readComment(block[1]);
    const lines = /(?:^|\n)((?:[ \t]*\/\/[^\n]*\n)+)$/.exec(above);
    if (lines) return readComment(lines[1]);
  }
  return behind ? readComment(behind[1]) : "";
}

/** The text of a comment, without its marks and the commands of Doxygen. */
export function readComment(comment: string) {
  const lines = comment
    .replace(/^\s*\/\*+!?<?|\*+\/\s*$/g, "")
    .split("\n")
    .map((line) =>
      line.replace(/^\s*(\/\/+!?<?|\*(?!\*)(?=\s|$))\s?/, "").trimEnd(),
    )
    // A line of dashes or stars is decoration.
    .filter((line) => !/^\s*[-=*#/~_]{3,}\s*$/.test(line));
  return (
    lines
      .join("\n")
      .replace(/[@\\](brief|short|details?|remarks?)\s+/g, "")
      .replace(/[@\\]t?param(?:\[[\w, ]*\])?\s+(\w+)\s*[:-]?\s*/g, "\n• $1: ")
      .replace(/[@\\](returns?|result)\s+/g, "\n→ ")
      .replace(
        /[@\\](note|warning|see|sa|pre|post|throws?|deprecated)\b\s*/g,
        (_, word: string) =>
          "\n" + word[0].toUpperCase() + word.slice(1) + ": ",
      )
      .replace(/[@\\](?:c|p|a|e|b|ref|code|endcode)\b\s*/g, "")
      // Lines of one paragraph flow together again.
      .replace(/([^\n])\n[ \t]*(?=[^\s•→\-*\d])/g, "$1 ")
      .replace(/\n{2,}/g, "\n")
      .replace(/[ \t]{2,}/g, " ")
      .trim()
  );
}
