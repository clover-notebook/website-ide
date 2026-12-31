import type { SyntaxNode } from "@lezer/common";
import { parseC } from "../editor/cSyntax.ts";
import { parseCpp } from "../editor/cppSyntax.ts";

// What a type of the source is for a person: a number, a text, a structure with
// fields. Everything comes from the text of the file and its headers.

export type Choice = { name: string; value: number };
export type NumberShape = {
  kind: "number";
  type: string;
  real: boolean;
  unsigned: boolean;
  /** Only true or false. */
  truth?: boolean;
  /** The names of an enum. */
  choices?: Choice[];
};
export type Field = { name: string; shape: Shape };
export type Shape =
  | NumberShape
  /** `fixed` is an array of letters that has its own room. */
  | { kind: "text"; object: boolean; fixed?: boolean }
  /** Values one after the other: behind a pointer, in a vector or an array. */
  | { kind: "list"; element: NumberShape; vector: boolean; fixed?: boolean }
  | { kind: "structure"; type: string; fields: Field[]; pointer?: boolean }
  /** Nobody can type it. */
  | { kind: "other"; pointer: boolean };

type Known = {
  node: SyntaxNode;
  source: string;
  /** From `typedef char *Name`. */
  stars: number;
  arrays: number;
};
export type Types = Map<string, Known>;

/** More names than this would make an endless menu. */
const mostChoices = 24;
const deepest = 8;

const wholeTypes =
  /^(?:size_t|ssize_t|ptrdiff_t|u?int(?:_fast|_least)?(?:8|16|32|64)_t|u?int(?:max|ptr)_t|time_t|clock_t|wchar_t|char(?:8|16|32)_t|byte)$/;

export const textOf = (node: SyntaxNode, source: string) =>
  source.slice(node.from, node.to);
export const parse = (source: string, cpp: boolean) =>
  (cpp ? parseCpp : parseC)(source);

/** The declarator inside of another one, such as `name[3]` in `*name[3]`. */
export function insideOf(declarator: SyntaxNode): SyntaxNode | null {
  for (let child = declarator.firstChild; child; child = child.nextSibling)
    if (/(Declarator|Identifier)$/.test(child.name)) return child;
  return null;
}

/** The part of a declaration that names its type. */
export function typeIn(declaration: SyntaxNode) {
  for (let child = declaration.firstChild; child; child = child.nextSibling)
    if (
      /^(PrimitiveType|SizedTypeSpecifier|(Struct|Enum|Union|Class)Specifier|TypeIdentifier|ScopedTypeIdentifier|TemplateType|PlaceholderTypeSpecifier)$/.test(
        child.name,
      )
    )
      return child;
  return null;
}

const bodyOf = (node: SyntaxNode) =>
  node.getChild("FieldDeclarationList") ?? node.getChild("EnumeratorList");

/** Every structure, enum and other name of a type in these sources. */
export function typesIn(sources: string[], cpp: boolean): Types {
  const types: Types = new Map();
  for (const source of sources) {
    const add = (name: string, node: SyntaxNode, stars = 0, arrays = 0) => {
      // The declaration of a structure alone says nothing about it.
      const old = types.get(name);
      if (!old || (bodyOf(node) && !bodyOf(old.node)))
        types.set(name, { node, source, stars, arrays });
    };
    parse(source, cpp).iterate({
      enter({ name, node }) {
        if (name === "CompoundStatement")
          return /^(NamespaceDefinition|LinkageSpecification)$/.test(
            node.parent?.name ?? "",
          );
        if (/^(Struct|Union|Class|Enum)Specifier$/.test(name)) {
          const own = node.getChild("TypeIdentifier");
          if (!own || !bodyOf(node)) return;
          const written = textOf(own, source);
          add(`${name[0] === "E" ? "enum" : "struct"} ${written}`, node);
          if (cpp) add(written, node);
        } else if (name === "AliasDeclaration") {
          const own = node.getChild("TypeIdentifier");
          const target = node.getChild("TypeDescriptor");
          const type = target && typeIn(target);
          if (own && type)
            add(
              textOf(own, source),
              type,
              textOf(target, source).split("*").length - 1,
            );
        } else if (name === "TypeDefinition") {
          const type = typeIn(node);
          if (!type) return;
          for (let at = type.nextSibling; at; at = at.nextSibling) {
            const { name, stars, arrays, other } = readDeclarator(at, source);
            if (name && !other) add(name, type, stars, arrays);
          }
        }
      },
    });
  }
  return types;
}

/** What stands around a name: stars, brackets or something else. */
export function readDeclarator(node: SyntaxNode | null, source: string) {
  let stars = 0,
    arrays = 0,
    reference = false,
    other = false,
    name = "";
  for (let at = node; at; at = insideOf(at))
    if (/PointerDeclarator$/.test(at.name)) stars++;
    else if (/ArrayDeclarator$/.test(at.name)) arrays++;
    else if (/ReferenceDeclarator$/.test(at.name)) reference = true;
    else if (/Identifier$/.test(at.name)) {
      name = textOf(at, source);
      break;
    } else if (!/ParenthesizedDeclarator$/.test(at.name)) other = true;
  return { stars, arrays, reference, other, name };
}

const numberShape = (type: string, more: Partial<NumberShape> = {}): Shape => ({
  kind: "number",
  type,
  real: false,
  unsigned: false,
  ...more,
});

function choicesIn(node: SyntaxNode, source: string): Choice[] | undefined {
  const found: Choice[] = [];
  let next = 0;
  for (const item of node
    .getChild("EnumeratorList")!
    .getChildren("Enumerator")) {
    const id = item.getChild("Identifier");
    if (!id) return;
    const written = source.slice(id.to, item.to).replace(/^\s*=\s*/, "");
    if (written) {
      const shift = /^1[uUlL]*\s*<<\s*(\d+)$/.exec(written);
      const known = found.find(({ name }) => name === written);
      const value =
        known?.value ?? (shift ? 2 ** Number(shift[1]) : numberIn(written));
      // Calculated from something else: then none of the names is certain.
      if (value === undefined) return;
      next = value;
    }
    found.push({ name: textOf(id, source), value: next++ });
  }
  return found.length && found.length <= mostChoices ? found : undefined;
}

/** A number as it can stand in a source. */
export function numberIn(written: string): number | undefined {
  const text = written.replace(/['_\s]/g, "");
  const letter = /^'([^\\'])'$/.exec(written.trim());
  if (letter) return letter[1].codePointAt(0);
  const [, sign, digits] = /^([-+]?)(.*)$/.exec(text)!;
  const bare = /^0[xX]/.test(digits)
    ? digits.replace(/[uUlLzZ]+$/, "")
    : digits.replace(/[uUlLzZfF]+$/, "");
  const value = /^0[0-7]+$/.test(bare)
    ? parseInt(bare, 8)
    : /^(?:0[xXbB][\da-fA-F]+|\d*\.?\d+(?:[eE][-+]?\d+)?|\d+\.)$/.test(bare)
      ? Number(bare)
      : NaN;
  if (Number.isNaN(value)) return;
  return sign === "-" ? -value : value;
}

function fieldsIn(
  body: SyntaxNode,
  source: string,
  types: Types,
  depth: number,
): Field[] | undefined {
  const fields: Field[] = [];
  let open = body.parent!.name !== "ClassSpecifier";
  for (let part = body.firstChild; part; part = part.nextSibling) {
    if (part.name === "AccessSpecifier")
      open = textOf(part, source).startsWith("public");
    // One with a constructor is made in its own way.
    if (part.name === "FunctionDefinition" || part.name === "Declaration") {
      const own = body.parent!.getChild("TypeIdentifier");
      const text = textOf(part, source);
      if (own && new RegExp(`(^|\\s)${textOf(own, source)}\\s*\\(`).test(text))
        return;
    }
    if (part.name !== "FieldDeclaration") continue;
    if (part.getChild("static")) continue;
    if (!open) return;
    const type = typeIn(part);
    if (!type) return;
    let named = false;
    for (let at = type.nextSibling; at; at = at.nextSibling) {
      if (!/(Declarator|Identifier)$/.test(at.name)) continue;
      const found = readDeclarator(at, source);
      if (!found.name || found.other) {
        // A function of the structure has nothing to fill in.
        if (/^FunctionDeclarator$/.test(at.name)) named = true;
        continue;
      }
      named = true;
      const shape = shapeOf(type, source, types, found, depth + 1);
      fields.push({
        name: found.name,
        // Where a structure leads would never end in a list. It begins as NULL.
        shape:
          shape.kind === "structure" && shape.pointer
            ? { kind: "other", pointer: true }
            : shape,
      });
    }
    // The fields of a structure without a name belong to the one around it.
    if (!named && bodyOf(type) && type.name === "StructSpecifier")
      fields.push(...(fieldsIn(bodyOf(type)!, source, types, depth + 1) ?? []));
  }
  return fields;
}

/** What the type written here is, with these stars and brackets. */
export function shapeOf(
  node: SyntaxNode,
  source: string,
  types: Types,
  around: { stars: number; arrays: number },
  depth = 0,
): Shape {
  const { stars, arrays } = around;
  const pointer = stars > 0;
  const other: Shape = { kind: "other", pointer };
  if (depth > deepest || stars + arrays > 1) return other;
  const type = textOf(node, source).replace(/\s+/g, " ");
  const bare = type.replace(/^(::)?std::/, "").replace(/ /g, "");

  let base: Shape = other;
  if (node.name === "PrimitiveType" || node.name === "SizedTypeSpecifier") {
    if (type === "void" || type === "auto") return other;
    base = numberShape(type, {
      real: /float|double/.test(type),
      unsigned:
        /unsigned/.test(type) ||
        (wholeTypes.test(bare) && /^(u|size)/.test(bare)),
      truth: /^(_Bool|bool)$/.test(type) || undefined,
    });
  } else if (/^(string|string_view|basic_string<char>)$/.test(bare)) {
    return stars + arrays ? other : { kind: "text", object: true };
  } else if (/^vector</.test(bare)) {
    const inner = node
      .getChild("TemplateArgumentList")
      ?.getChild("TypeDescriptor");
    const written = inner && typeIn(inner);
    if (stars + arrays || !written || /[*&]/.test(textOf(inner, source)))
      return other;
    const element = shapeOf(
      written,
      source,
      types,
      { stars: 0, arrays: 0 },
      depth + 1,
    );
    return element.kind === "number"
      ? { kind: "list", element, vector: true }
      : other;
  } else if (node.name === "UnionSpecifier") return other;
  else if (bodyOf(node)) {
    if (node.name === "EnumSpecifier")
      base = numberShape(type, { choices: choicesIn(node, source) });
    else {
      const fields = fieldsIn(bodyOf(node)!, source, types, depth);
      if (!fields?.length) return other;
      const own = node.getChild("TypeIdentifier");
      base = {
        kind: "structure",
        type: own ? `struct ${textOf(own, source)}` : "",
        fields,
      };
    }
  } else {
    const word = type.replace(/^class /, "struct ").replace(/^.*::/, "");
    const known = types.get(word);
    if (known && known.node.from !== node.from) {
      const found = shapeOf(
        known.node,
        known.source,
        types,
        { stars: stars + known.stars, arrays: arrays + known.arrays },
        depth + 1,
      );
      // Written as here, because a structure behind a typedef can lack a name.
      // But the name of a pointer is not that of what it points to.
      if (found.kind === "structure" && found.pointer && !stars) return found;
      if (found.kind === "list" && (stars || arrays))
        return { ...found, element: { ...found.element, type } };
      if (found.kind === "structure" || found.kind === "number")
        return { ...found, type } as Shape;
      return found;
    }
    if (known && !bodyOf(known.node)) return other;
    if (/^(bool)$/.test(bare)) base = numberShape(type, { truth: true });
    else if (
      /^(FILE|va_list|jmp_buf)$/.test(bare) ||
      /^(struct|union) /.test(type)
    )
      return other;
    else
      // A name from a library, which is a number in most cases.
      base = numberShape(type, {
        unsigned: wholeTypes.test(bare) && /^(u|size)/.test(bare),
        real: /^(float|double)_t$/.test(bare),
      });
  }
  if (!stars && !arrays) return base;
  if (base.kind === "structure") return pointer ? { ...base, pointer } : other;
  if (base.kind !== "number") return other;
  const fixed = arrays > 0;
  return /^char$/.test(base.type)
    ? { kind: "text", object: false, fixed }
    : { kind: "list", element: base, vector: false, fixed };
}
