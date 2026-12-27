import { parser } from "@lezer/cpp";
import type { SyntaxNode } from "@lezer/common";
import { analyze } from "../codeMap/analyze.ts";
import type { CodeGraph, MapSymbol } from "../codeMap/model.ts";
import { declaredName } from "../editor/declarator.ts";
import {
  available,
  functionFor,
  hasCounter,
  isBinding,
  referenceField,
  type Draft,
} from "./edit.ts";
import { emit, type Place } from "./emit.ts";
import {
  bodies,
  contains,
  indexProgram,
  named,
  validName,
  type Block,
  type Index,
} from "./model.ts";

// Blocks keep code that they can't take apart, such as (double)count, as
// text. So the uses of a name come from the code map, which reads all of the
// code and knows its scopes, and are then found again in the blocks.
type Reading = {
  source: string;
  places: Place[];
  graph?: CodeGraph;
};
const readings = new WeakMap<Block, Reading>();

function read(program: Block): Reading {
  const known = readings.get(program);
  if (known) return known;
  const places: Place[] = [];
  const source = emit(program, 4, places);
  const file = { id: "draft", name: "draft.cpp", source };
  let graph: CodeGraph | undefined;
  try {
    graph = analyze([
      bodies(program)[0].role === "file"
        ? file
        : {
            ...file,
            source: "",
            cells: [{ id: "cell", kind: "code", source }],
          },
    ]);
  } catch {
    // Too large for a map. What can't be checked is reported as unsure.
  }
  const reading = { source, places, graph };
  readings.set(program, reading);
  return reading;
}

// Names of something else that is only spelled the same: labels, members, the
// parameters of a prototype and those of a macro.
function unrelated(node: SyntaxNode, record: boolean) {
  // In C, struct tm and a variable tm have nothing to do with each other.
  if (!record && /(Struct|Union|Enum)Specifier/.test(node.parent?.name ?? ""))
    return true;
  for (let at: SyntaxNode | null = node; at; at = at.parent)
    if (at.name === "ParameterDeclaration" || at.name === "TypeDefinition")
      return declaredName(at)?.from === node.from;
  return false;
}

// Every place where the name is written, except in strings and comments.
function spellings(
  source: string,
  name: string,
  { members = false, record = false } = {},
) {
  const found: number[] = [];
  if (!validName(name) || !source.includes(name)) return found;
  const names = ["Identifier", "TypeIdentifier", "NamespaceIdentifier"];
  if (members) names.push("FieldIdentifier");
  parser.parse(source + "\n").iterate({
    enter(node) {
      if (names.includes(node.name)) {
        if (
          source.slice(node.from, node.to) === name &&
          !unrelated(node.node, record)
        )
          found.push(node.from);
      } else if (node.name === "PreprocDirective") {
        const text = source.slice(node.from, node.to);
        const inputs = /^#\s*define\s+[\w$]+\(([^)]*)\)/.exec(text)?.[1];
        if (inputs?.split(",").some((input) => input.trim() === name))
          return false;
        const code = text.replace(
          /"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\/\/.*|\/\*[\s\S]*?\*\//g,
          (skipped) => " ".repeat(skipped.length),
        );
        if (/^#\s*include\b/.test(code)) return false;
        for (const word of code.matchAll(/[\p{L}_$][\p{L}\p{N}\p{M}_$]*/gu)) {
          const end = word.index + word[0].length;
          // With value_##type, a macro can put the name together.
          const joined =
            (/^\s*##/.test(code.slice(end)) && name.startsWith(word[0])) ||
            (/##\s*$/.test(code.slice(0, word.index)) &&
              name.endsWith(word[0]));
          if (word[0] === name || joined) found.push(node.from + word.index);
        }
        return false;
      }
    },
  });
  return found;
}

const isName = ({ node, part }: Place) => {
  const field = node.parts[part];
  return typeof field !== "string" && "text" in field && field.label === "Name";
};

function symbolOf({ graph, places }: Reading, id: string) {
  const place = places.find((p) => p.node.id === id && isName(p));
  return (
    place && graph?.symbols.find((symbol) => symbol.site?.offset === place.from)
  );
}

// Where the name of a symbol is used, apart from its own declaration.
function usesOf(reading: Reading, symbol: MapSymbol, name: string) {
  const graph = reading.graph!;
  // A call of a lambda leads to its body, not to the variable that has it.
  const next = graph.symbols[symbol.id + 1];
  const body = next?.kind === "Lambda" && next.name === name ? next.id : -1;
  const uses = new Set((symbol.alsoAt ?? []).map((site) => site.offset));
  for (const { to, site } of graph.references) {
    if (to !== symbol.id && to !== body) continue;
    // A use of a member, such as p->x, covers the whole expression.
    const at = site.offset + site.len - name.length;
    if (reading.source.startsWith(name, at)) uses.add(at);
  }
  return uses;
}

// What each written name stands for. Names that the map leaves open, such as
// one inside a macro, are missing.
function meanings(reading: Reading, name: string) {
  const found = new Map<number, MapSymbol>();
  for (const symbol of reading.graph?.symbols ?? []) {
    if (symbol.site && symbol.kind !== "Lambda")
      found.set(symbol.site.offset + symbol.site.len - name.length, symbol);
    if (!symbol.site) continue;
    for (const at of usesOf(reading, symbol, name)) found.set(at, symbol);
  }
  return found;
}

const placeAt = ({ places }: Reading, at: number) =>
  places.findLast((p) => p.from <= at);

/** Uses of a name that now mean another variable, or none. */
export type Stranded = { name: string; blocks: string[]; others: string[] };

function strand(reading: Reading, name: string, uses: Iterable<number>) {
  const blocks = new Set<string>();
  for (const at of uses) {
    const place = placeAt(reading, at);
    if (place) blocks.add(place.node.id);
  }
  return { name, blocks: [...blocks], others: declarers(reading, name) };
}
const declarers = ({ places }: Reading, name: string) =>
  places.filter((p) => isName(p) && p.text === name).map((p) => p.node.id);

export type Renamed = {
  /** The new texts of the parts of each block. */
  texts: Map<string, Map<number, string>>;
  stranded: Stranded[];
  before: CodeGraph | undefined;
};

export function rename(
  draft: Draft,
  index: Index,
  block: Block,
  next: string,
): Renamed {
  const name = named(block);
  const texts: Renamed["texts"] = new Map();
  function set(node: Block, part: number, text: string) {
    const parts = texts.get(node.id) ?? new Map<number, string>();
    texts.set(node.id, parts.set(part, text));
  }
  const binding = isBinding(block) || hasCounter(block);
  const reading = read(draft.program);
  const symbol = binding ? symbolOf(reading, block.id) : undefined;
  const uses = symbol ? usesOf(reading, symbol, name) : new Set<number>();
  const own = new Set(
    reading.places
      .filter((p) => p.node.id === block.id && isName(p))
      .map((p) => p.from),
  );
  const sorted = [...uses].filter((at) => !own.has(at)).sort((a, b) => a - b);
  let at = 0;
  for (const { node, part, text, from } of reading.places) {
    let changed = "";
    let end = 0;
    for (; sorted[at] < from + text.length; at++) {
      const start = sorted[at] - from;
      changed += text.slice(end, start) + next;
      end = start + name.length;
    }
    if (end) set(node, part, changed + text.slice(end));
  }
  const known = meanings(reading, name);
  const missed = spellings(reading.source, name, {
    members: symbol?.kind === "Field",
    record: !binding,
  }).filter((place) => !own.has(place) && !known.has(place));
  // Values that aren't connected yet are not part of the program.
  if (binding)
    for (const node of index.nodes.values()) {
      if (contains(index, draft.program.id, node.id)) continue;
      const key = referenceField(node);
      const target = () => available(index, node.id).get(name) === block;
      node.parts.forEach((field, part) => {
        if (typeof field === "string" || field.tag !== "field") return;
        if (field.label === key) {
          if (
            field.text === name &&
            (block.kind === "Function"
              ? functionFor(index, node) === block
              : target())
          )
            set(node, part, next);
        } else if (field.control === "code" && target()) {
          let text = field.text;
          for (const start of spellings(text, name).reverse())
            text =
              text.slice(0, start) + next + text.slice(start + name.length);
          if (text !== field.text) set(node, part, text);
        }
      });
    }
  const stranded = [...(draft.stranded ?? [])];
  if (missed.length) stranded.push(strand(reading, name, missed));
  return { texts, stranded, before: reading.graph };
}

// A new name is free if everything still means the same with it.
export function clashes(after: Draft, id: string, { before }: Renamed) {
  const index = indexProgram(after.program, after.loose);
  const block = index.nodes.get(id)!;
  const peers = index.listOf.get(id)?.items ?? [];
  if (
    block.kind !== "Function" &&
    named(block) &&
    peers.some(
      (peer) =>
        peer !== block &&
        (isBinding(peer) || ["Record", "Namespace"].includes(peer.kind)) &&
        // A namespace can be opened again, and C keeps its records apart.
        !(peer.kind === "Namespace" && block.kind === "Namespace") &&
        !(peer.kind === "Record" && !after.cpp) &&
        !(block.kind === "Record" && !after.cpp && peer.kind !== "Record") &&
        named(peer) === named(block),
    )
  )
    return true;
  if (!isBinding(block) && !hasCounter(block)) return false;
  const now = read(after.program).graph;
  return (
    !!before &&
    !!now &&
    (before.symbols.length !== now.symbols.length ||
      before.references.length !== now.references.length ||
      before.references.some(
        ({ from, to }, i) =>
          from !== now.references[i].from || to !== now.references[i].to,
      ))
  );
}

// After a block was removed or moved, names in it can lose some of their
// uses, which would then mean another variable or none.
export function noteLostUses(before: Draft, after: Draft, id: string): Draft {
  const index = indexProgram(before.program, before.loose);
  const old = read(before.program);
  const now = read(after.program);
  const stranded: Stranded[] = [];
  for (const block of index.nodes.values()) {
    if (!isBinding(block) && block.kind !== "Record") continue;
    const name = named(block);
    if (!validName(name) || !contains(index, id, block.id)) continue;
    const kept = symbolOf(now, block.id);
    if (block.kind === "Record") {
      const left = now.places.some((p) => p.node.id === block.id)
        ? []
        : spellings(now.source, name, { record: true });
      if (left.length) stranded.push(strand(now, name, left));
      continue;
    }
    const symbol = symbolOf(old, block.id);
    if (!symbol) continue;
    const users = new Set(
      [...usesOf(old, symbol, name)].map((at) => placeAt(old, at)?.node.id),
    );
    const mine = kept ? usesOf(now, kept, name) : new Set<number>();
    const lost = spellings(now.source, name, {
      members: symbol.kind === "Field",
    }).filter((at) => {
      const user = placeAt(now, at)?.node.id;
      return !mine.has(at) && user !== block.id && users.has(user);
    });
    if (lost.length) stranded.push(strand(now, name, lost));
  }
  return stranded.length
    ? { ...after, stranded: [...(after.stranded ?? []), ...stranded] }
    : after;
}

/** The first name that code still uses although its declaration is gone. */
export function strandedName(draft: Draft) {
  if (!draft.stranded?.length) return;
  const reading = read(draft.program);
  for (const { name, blocks, others } of draft.stranded) {
    const known = meanings(reading, name);
    for (const at of spellings(reading.source, name, {
      members: true,
      record: true,
    })) {
      const node = placeAt(reading, at)?.node;
      if (!node || !blocks.includes(node.id)) continue;
      const symbol = known.get(at);
      const declared =
        symbol?.site && placeAt(reading, symbol.site.offset)?.node;
      if (!declared || (declared !== node && others.includes(declared.id)))
        return { name, node };
    }
  }
}
