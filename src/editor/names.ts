import { cppLanguage } from "@codemirror/lang-cpp";
import type { SyntaxNode } from "@lezer/common";
import { readableCpp } from "./cppSyntax.ts";
import { readableC } from "./cSyntax.ts";
import { functionsIn } from "./functions.ts";
import { declaredName } from "./signatures.ts";

export type NameKind = "function" | "type" | "macro" | "variable";
/** A name that a file defines outside of any function. */
export type FoundName = {
  // In C++ with the names around it, such as "geometry::Circle::area".
  name: string;
  kind: NameKind;
  line: number;
};

const typeSpecifiers = new Set([
  "StructSpecifier",
  "UnionSpecifier",
  "ClassSpecifier",
  "EnumSpecifier",
]);

/** Lists what can be looked up in a file: what it defines, not what it uses. */
export function namesIn(source: string, cpp: boolean): FoundName[] {
  const tree = cppLanguage.parser.parse(
    cpp ? readableCpp(source) : readableC(source),
  );
  const text = (node: SyntaxNode) => source.slice(node.from, node.to);
  const found: { name: string; kind: NameKind; at: number }[] = functionsIn(
    tree,
    source,
  ).map(({ name, id }) => ({ name, kind: "function", at: id.from }));

  function inside(node: SyntaxNode | null, path: string[], members = false) {
    for (let child = node?.firstChild; child; child = child.nextSibling)
      visit(child, path, members);
  }
  function add(id: SyntaxNode | null, kind: NameKind, path: string[]) {
    if (id)
      found.push({ name: [...path, text(id)].join("::"), kind, at: id.from });
  }
  function visit(node: SyntaxNode, path: string[], members: boolean) {
    // C has no scopes around a type, so a structure inside another is global.
    const within = (name: string) => (cpp ? [...path, name] : path);
    if (typeSpecifiers.has(node.name)) {
      const body =
        node.getChild("FieldDeclarationList") ??
        node.getChild("EnumeratorList");
      if (!body) return;
      const id = node.getChild("TypeIdentifier");
      add(id, "type", path);
      const inner = id ? within(text(id)) : path;
      if (body.name === "FieldDeclarationList") inside(body, inner, true);
      else
        for (const value of body.getChildren("Enumerator"))
          add(
            value.firstChild,
            "variable",
            // Only the names of "enum class" need the type before them.
            node.getChild("class") || node.getChild("struct") ? inner : path,
          );
      return;
    }
    switch (node.name) {
      case "NamespaceDefinition": {
        const names = node.getChildren("Identifier").map(text);
        return inside(node.getChild("CompoundStatement"), [...path, ...names]);
      }
      case "LinkageSpecification":
        inside(node.getChild("CompoundStatement"), path);
        return inside(node, path);
      case "TemplateDeclaration":
        return inside(node, path, members);
      case "TypeDefinition": {
        const tag = [...typeSpecifiers]
          .map((type) => node.getChild(type))
          .find(Boolean);
        if (tag) visit(tag, path, members);
        const tagName = tag?.getChild("TypeIdentifier");
        const defined = !!tag?.lastChild?.name.endsWith("List");
        for (let child = node.firstChild; child; child = child.nextSibling) {
          if (!/Declarator$|^TypeIdentifier$/.test(child.name)) continue;
          const id = declaredName(child, "TypeIdentifier");
          // "typedef struct node { … } node;" is one name for a reader.
          if (id && !(defined && tagName && text(tagName) === text(id)))
            add(id, "type", path);
        }
        return;
      }
      case "AliasDeclaration":
        return add(node.getChild("TypeIdentifier"), "type", path);
      case "FieldDeclaration":
      case "FunctionDefinition":
        // Types inside of it, or before its declarator.
        for (let child = node.firstChild; child; child = child.nextSibling)
          if (typeSpecifiers.has(child.name)) visit(child, path, members);
        return;
      case "Declaration": {
        const elsewhere = !!node.getChild("extern");
        for (let child = node.firstChild; child; child = child.nextSibling)
          if (typeSpecifiers.has(child.name)) visit(child, path, members);
          else if (
            !elsewhere &&
            !members &&
            /^(Identifier|(Init|Array|Pointer|Reference|Function)Declarator)$/.test(
              child.name,
            ) &&
            !isPrototype(child)
          )
            add(declaredName(child), "variable", path);
      }
    }
  }
  inside(tree.topNode, []);

  // The parser takes the rest of the line as one piece of text.
  for (const match of source.matchAll(/^[ \t]*#[ \t]*define[ \t]+(\w+)/gm)) {
    // The line above, without copying everything before it.
    const end = match.index - 1;
    const above = source.slice(source.lastIndexOf("\n", end - 1) + 1, end);
    const guard = above.match(/^[ \t]*#[ \t]*ifndef[ \t]+(\w+)/);
    // The name that keeps a header from being read twice is of no interest.
    const empty = /^[ \t]*(\n|$)/.test(
      source.slice(match.index + match[0].length),
    );
    if (guard?.[1] === match[1] && empty) continue;
    found.push({
      name: match[1],
      kind: "macro",
      at: match.index + match[0].length - match[1].length,
    });
  }

  found.sort((a, b) => a.at - b.at);
  let line = 1,
    counted = 0;
  return found.map(({ name, kind, at }) => {
    for (; counted < at; counted++)
      if (source.charCodeAt(counted) === 10) line++;
    return { name, kind, line };
  });
}

// "int area(int);" and "int *copy(int);" declare a function. A variable that
// points to one has its name in parentheses.
function isPrototype(node: SyntaxNode): boolean {
  if (node.name === "FunctionDeclarator")
    return node.firstChild?.name !== "ParenthesizedDeclarator";
  for (let child = node.firstChild; child; child = child.nextSibling)
    if (/Declarator$/.test(child.name)) return isPrototype(child);
  return false;
}

/**
 * How well a name fits what someone types: 0 is the best, and undefined does
 * not fit. The part after the last "::" counts most.
 */
export function matchName(name: string, query: string) {
  const wanted = query.toLowerCase().replace(/\s*\(\)?$/, "");
  const whole = name.toLowerCase();
  const own = whole.slice(whole.lastIndexOf("::") + 1).replace(/^:/, "");
  if (!wanted) return undefined;
  if (own === wanted || whole === wanted) return 0;
  if (own.startsWith(wanted)) return 1;
  // The beginning of a word: "add" finds list_add and listAdd.
  const at = whole.indexOf(wanted);
  if (at < 0) return undefined;
  const words = name.replace(/([a-z\d])([A-Z])/g, "$1 $2").split(/[ _:]+/);
  return words.some((word) => word.toLowerCase().startsWith(wanted)) ||
    /[_:]/.test(whole[at - 1] ?? "")
    ? 2
    : 3;
}
