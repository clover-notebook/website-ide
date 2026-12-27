import { t, msg } from "../i18n/translate.ts";
import { uid } from "../model.ts";
import {
  bodies,
  children,
  contains,
  fields,
  group,
  groups,
  indexProgram,
  inputs,
  isBody,
  isValue,
  named,
  validName,
  type Block,
  type Group,
  type Index,
  type Part,
} from "./model.ts";
import { reserved } from "../editor/symbols.ts";
import { type Stranded, clashes, noteLostUses, rename } from "./names.ts";
import { callFor, list, number, reference, uniqueName } from "./palette.ts";

type BadName = "taken" | "reserved" | "invalid";
export type Draft = {
  program: Block;
  // A new expression can sit on the board until its output is connected.
  // It has no side effects and cannot silently disappear on Apply.
  loose: { scope: string; node: Block }[];
  cpp?: boolean;
  // A name that can't stay. Its uses can't be told apart from those of
  // another name any more, so another try starts from the draft before it.
  badName?: { id: string; base: Draft; reason: BadName };
  // Uses of a name that lost their declaration.
  stranded?: Stranded[];
};
export const indexDraft = (draft: Draft) =>
  indexProgram(draft.program, draft.loose);

function copy(node: Block): Block {
  return {
    ...node,
    id: uid(),
    parts: node.parts.map((part) => {
      if (typeof part === "string" || part.tag === "field") return part;
      if (part.tag === "input") return { ...part, value: copy(part.value) };
      return { ...part, id: uid(), items: part.items.map(copy) };
    }),
  };
}

// Structural sharing keeps Undo proportional to the paths that changed,
// including when a single character is typed in a large imported file.
function transform(
  draft: Draft,
  index: Index,
  ids: string[],
  update: (node: Block) => Block,
): Draft {
  const paths = new Set<string>();
  for (const id of ids) {
    for (
      let node = index.nodes.get(id);
      node && !paths.has(node.id);
      node = index.owner.get(node.id)
    )
      paths.add(node.id);
  }
  function visit(node: Block): Block {
    if (!paths.has(node.id)) return node;
    const parts = node.parts.map((part) => {
      if (typeof part === "string" || part.tag === "field") return part;
      if (part.tag === "input") return { ...part, value: visit(part.value) };
      return { ...part, items: part.items.map(visit) };
    });
    return update({ ...node, parts });
  }
  return {
    ...draft,
    program: visit(draft.program),
    loose: draft.loose.map((p) => ({ ...p, node: visit(p.node) })),
  };
}
export function updateNode(
  draft: Draft,
  id: string,
  update: (node: Block) => Block,
): Draft {
  const index = indexDraft(draft);
  if (!index.nodes.has(id)) throw Error(t("Choose a block on this board."));
  return transform(draft, index, [id], (node) =>
    node.id === id ? update(node) : node,
  );
}

export function updateGroup(
  draft: Draft,
  id: string,
  change: (list: Group) => Group,
) {
  const index = indexDraft(draft);
  const owner = index.owner.get(id);
  if (!owner) throw Error(t("Choose a destination for this block."));
  return transform(draft, index, [owner.id], (node) =>
    node.id !== owner.id
      ? node
      : {
          ...node,
          parts: node.parts.map((part) =>
            typeof part !== "string" && part.tag === "group" && part.id === id
              ? separateLines(change(part))
              : part,
          ),
        },
  );
}

// Whitespace belongs to positions in an imported sequence. Reordering
// must never let a line comment swallow the next step or a closing brace,
// or move a preprocessor directive to the middle of a line.
function separateLines(group: Group) {
  if (!isBody(group) || !group.gaps) return group;
  const gaps = group.gaps.slice();
  const braced = group.braces === "braced";
  group.items.forEach((node, i) => {
    const directive =
      node.kind === "Define" ||
      node.kind === "Include" ||
      (node.kind === "Source" && named(node, "Source").startsWith("#"));
    const lineComment =
      node.kind === "Comment" && named(node, "Comment").startsWith("//");
    if (directive && (braced || i > 0) && !gaps[i].includes("\n"))
      gaps[i] = "\n" + gaps[i];
    if (
      (directive || lineComment) &&
      (braced || i < group.items.length - 1) &&
      !gaps[i + 1].includes("\n")
    )
      gaps[i + 1] = "\n" + gaps[i + 1];
  });
  return { ...group, gaps };
}

function insert(list: Group, at: number, node: Block): Group {
  const items = list.items.toSpliced(at, 0, node);
  const gaps = list.gaps?.slice();
  if (
    !gaps ||
    !list.items.length ||
    list.braces === "single" ||
    (list.braces === "braced" && !gaps.some((gap) => gap.includes("\n")))
  )
    return { ...list, items, gaps: undefined, braces: list.braces && "braced" };
  const separator = isBody(list)
    ? "\n" +
      (gaps[Math.min(at, list.items.length - 1)].match(/\n([ \t]*)$/)?.[1] ??
        "")
    : (list.separator ?? ", ");
  gaps.splice(at === 0 ? 1 : at, 0, separator);
  return { ...list, items, gaps };
}

function remove(list: Group, id: string): Group {
  const at = list.items.findIndex((n) => n.id === id);
  if (at < 0) throw Error(t("Choose a block in this sequence."));
  if (list.separator && list.items.length === 1)
    throw Error(t("Keep at least one value on a stream."));
  const items = list.items.toSpliced(at, 1);
  const gaps = items.length
    ? list.gaps?.toSpliced(at === 0 ? 1 : at, 1)
    : undefined;
  return {
    ...list,
    items,
    gaps,
    braces: list.braces === "single" ? "braced" : list.braces,
  };
}

export function add(draft: Draft, listId: string, node: Block, at?: number) {
  return updateGroup(draft, listId, (list) => {
    if (isBody(list) && (isValue(node) || node.kind === "Parameter"))
      throw Error(t("Connect this value to an input socket."));
    if (
      !isBody(list) &&
      (list.role === "parameters" ? node.kind !== "Parameter" : !isValue(node))
    )
      throw Error(t("Choose a compatible value."));
    if (
      node.kind === "Function" &&
      list.items.some((n) => n.kind === "Function" && named(n) === named(node))
    )
      throw Error(t("This function already exists. Open its body to edit it."));
    return insert(list, at ?? list.items.length, node);
  });
}

export function discard(draft: Draft, id: string): Draft {
  return noteLostUses(draft, take(draft, id), id);
}

function take(draft: Draft, id: string): Draft {
  const index = indexDraft(draft);
  const list = index.listOf.get(id);
  if (list) return updateGroup(draft, list.id, (items) => remove(items, id));
  if (draft.loose.some((entry) => entry.node.id === id))
    return { ...draft, loose: draft.loose.filter((p) => p.node.id !== id) };
  throw Error(t("Replace the value at its input or disconnect its wire."));
}

export function duplicate(draft: Draft, id: string) {
  const index = indexDraft(draft),
    list = index.listOf.get(id);
  if (!list) throw Error(t("Choose a block to duplicate."));
  const node = copy(index.nodes.get(id)!);
  const at = list.items.findIndex((n) => n.id === id);
  if (
    ["Variable", "Array", "Define", "Record", "Namespace"].includes(node.kind)
  ) {
    const name = uniqueName(index, named(node));
    node.parts = node.parts.map((p) =>
      typeof p !== "string" && p.tag === "field" && p.label === "Name"
        ? { ...p, text: name }
        : p,
    );
  }
  return { draft: add(draft, list.id, node, at + 1), id: node.id };
}

// Moving an execution link changes order. Dragging a node's title changes
// only its position. Neither operation creates an arbitrary goto or cycle.
export function move(draft: Draft, id: string, groupId: string, at: number) {
  const index = indexDraft(draft);
  const source = index.listOf.get(id),
    dest = index.lists.get(groupId);
  if (!source || !dest || source.role !== dest.role)
    throw Error(t("Move this block within a compatible sequence."));
  if (contains(index, id, groupId))
    throw Error(t("A block cannot contain itself."));
  const from = source.items.findIndex((n) => n.id === id);
  const node = source.items[from];
  if (source === dest) {
    at = Math.max(0, Math.min(at, source.items.length - 1));
    if (from === at) return draft;
    const items = source.items.toSpliced(from, 1).toSpliced(at, 0, node);
    const moved = updateGroup(draft, source.id, (list) => ({ ...list, items }));
    return noteLostUses(draft, moved, id);
  }
  return noteLostUses(draft, add(take(draft, id), groupId, node, at), id);
}

export function addElse(node: Block): Block {
  if (node.kind !== "If" || bodies(node).length !== 1)
    throw Error(t("This branch already has an else arm."));
  const parts = node.parts.map((part) =>
    typeof part !== "string" && part.tag === "group" && part.braces === "single"
      ? { ...part, braces: "braced" as const, gaps: undefined }
      : part,
  );
  return {
    ...node,
    parts: [...parts, " else ", group("flow", msg("Else"), [], "braced")],
  };
}

export function addValue(node: Block): Block {
  if (
    inputs(node).length ||
    !["Variable", "Array", "Return"].includes(node.kind)
  )
    throw Error(t("This block already has a value."));
  const parts = node.parts.slice();
  const last = parts.pop();
  if (typeof last !== "string" || !last.endsWith(";"))
    throw Error(t("Edit this incomplete statement as text."));
  const socket: Part = {
    tag: "input",
    label: "Value",
    value: node.kind === "Array" ? list([number()]) : number(),
  };
  return {
    ...node,
    parts: [
      ...parts,
      last.slice(0, -1),
      node.kind === "Return" ? " " : " = ",
      socket,
      ";",
    ],
  };
}

export function removeValue(node: Block): Block {
  const at = node.parts.findIndex(
    (part) => typeof part !== "string" && part.tag === "input",
  );
  if (at < 0 || !["Variable", "Array", "Return"].includes(node.kind))
    throw Error(t("This value is required."));
  const parts = node.parts.toSpliced(at, 1);
  const before = parts[at - 1];
  if (typeof before === "string")
    parts[at - 1] = before
      .replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|=/g, (s) => (s === "=" ? "" : s))
      .replace(/[ \t]+$/, "");
  if (node.kind === "Array" && !named(node, "Size")) {
    const length = inputs(inputs(node)[0].value).length;
    return {
      ...node,
      parts: parts.map((part) =>
        typeof part !== "string" &&
        part.tag === "field" &&
        part.label === "Size"
          ? { ...part, text: String(length || 1) }
          : part,
      ),
    };
  }
  return { ...node, parts };
}

export const hasCounter = (node: Block) =>
  (node.kind === "For" || node.kind === "Range") &&
  fields(node).some((f) => f.label === "Name");
export const isBinding = (node: Block) =>
  ["Variable", "Array", "Define", "Function", "Parameter"].includes(node.kind);
export const referenceField = (node: Block) =>
  node.kind === "Reference"
    ? "Variable"
    : ["Assign", "Change"].includes(node.kind)
      ? "Target"
      : ["Result", "Call"].includes(node.kind)
        ? "Function"
        : undefined;

// A visual reference must be in scope and come before the consumer. Work
// outwards from a statement, keeping the nearest declaration of each name.
export function available(index: Index, id: string) {
  const scope = new Map<string, Block>();
  function include(node: Block) {
    const name = named(node);
    if (isBinding(node) && !scope.has(name)) scope.set(name, node);
  }
  let node = index.nodes.get(id) ?? index.owner.get(id);
  while (node) {
    // Unconnected expressions sit at the end of their board. They retain
    // bindings during a rename and are checked again at the actual socket.
    const detached = index.detached.get(node.id);
    const list = detached
      ? index.lists.get(detached)
      : index.listOf.get(node.id);
    if (list && isBody(list)) {
      const end = detached ? list.items.length : list.items.indexOf(node);
      for (let i = end - 1; i >= 0; i--) include(list.items[i]);
    }
    const parent = index.owner.get(detached ?? node.id);
    if (
      parent &&
      hasCounter(parent) &&
      (list?.role === "flow" ||
        inputs(parent).some(
          (p) => p.label === "Condition" && p.value === node,
        )) &&
      !scope.has(named(parent))
    )
      scope.set(named(parent), parent);
    if (parent?.kind === "Function") {
      groups(parent)
        .find((g) => g.role === "parameters")
        ?.items.forEach(include);
      include(parent);
    }
    node = parent;
  }
  return scope;
}

// Overloaded functions and calls through pointers need type information.
// Only offer navigation or rename a call when one definition is in scope.
export function functionFor(index: Index, node: Block) {
  if (node.kind !== "Call" && node.kind !== "Result") return;
  const name = named(node, "Function");
  const fn = available(index, node.id).get(name);
  if (fn?.kind !== "Function") return;
  const peers = index.listOf.get(fn.id)?.items ?? [];
  if (
    peers.some(
      (other) =>
        other !== fn && other.kind === "Function" && named(other) === name,
    )
  )
    return;
  return fn;
}

function grouped(node: Block): Block {
  if (
    ![
      "Operation",
      "Compare",
      "Logic",
      "Unary",
      "Choose",
      "Expression",
    ].includes(node.kind)
  )
    return node;
  const start = node.parts[0],
    end = node.parts.at(-1);
  if (
    typeof start === "string" &&
    start.trimStart().startsWith("(") &&
    typeof end === "string" &&
    end.trimEnd().endsWith(")")
  )
    return node;
  return { ...node, parts: ["(", ...node.parts, ")"] };
}

export function changeField(
  draft: Draft,
  id: string,
  label: string,
  text: string,
) {
  // The name on show may have mixed up two variables. Go back before it.
  if (label === "Name" && draft.badName?.id === id) draft = draft.badName.base;
  const index = indexDraft(draft),
    block = index.nodes.get(id)!;
  const current = fields(block).find((f) => f.label === label);
  if (!current || current.text === text) return draft;
  const naming = label === "Name";
  const renamed = naming ? rename(draft, index, block, text) : undefined;
  const ids = new Set([id, ...(renamed?.texts.keys() ?? [])]);
  const changed = transform(draft, index, [...ids], (node) => {
    if (!ids.has(node.id)) return node;
    const own = node.id === id;
    const texts = renamed?.texts.get(node.id);
    const editOperator = own && label === "Operator" && isValue(node);
    const parts = node.parts.map((part, i): Part => {
      const next = texts?.get(i);
      if (typeof part === "string") return next ?? part;
      if (part.tag === "field") {
        if (own && part.label === label) return { ...part, text };
        return next === undefined ? part : { ...part, text: next };
      }
      if (editOperator && part.tag === "input")
        return { ...part, value: grouped(part.value) };
      return part;
    });
    if (own && current.control === "type" && /[\p{L}\p{N}_$]$/u.test(text)) {
      // A star or ampersand can separate a type from a name with no space.
      const at = node.parts.indexOf(current);
      const next = parts[at + 1];
      if (
        next &&
        typeof next !== "string" &&
        next.tag === "field" &&
        next.label === "Name"
      )
        parts.splice(at + 1, 0, " ");
    }
    const result = { ...node, parts };
    return editOperator ? grouped(result) : result;
  });
  if (!naming) return changed;
  const named = { ...changed, stranded: renamed!.stranded };
  // The blocks read C with the grammar of C++, so its words are taken in both.
  const reason: BadName | undefined =
    !validName(text) && validName(current.text)
      ? "invalid"
      : current.control === "name" && reserved(text, "c++")
        ? "reserved"
        : clashes(named, id, renamed!)
          ? "taken"
          : undefined;
  return reason ? { ...named, badName: { id, base: draft, reason } } : named;
}

function replaceInput(
  draft: Draft,
  index: Index,
  socket: string,
  value: Block,
) {
  const parent = index.owner.get(socket);
  if (index.lists.get(socket)?.role === "items")
    return add(draft, socket, value);
  if (!parent || !inputs(parent).some((p) => p.value.id === socket))
    throw Error(t("Choose an input socket."));
  if (!isValue(value)) throw Error(t("Only a value can be connected here."));
  if (
    value.kind === "List" &&
    !["Variable", "Array", "List", "Result", "Call"].includes(parent.kind)
  )
    throw Error(t("Connect a list to an array or a compatible initializer."));
  const next = grouped(value);
  return updateNode(draft, socket, () => next);
}

export function setInput(draft: Draft, socket: string, value: Block): Draft {
  return replaceInput(draft, indexDraft(draft), socket, value);
}

export function connect(draft: Draft, from: string, socket: string) {
  const index = indexDraft(draft);
  const source = index.nodes.get(from);
  if (
    !source ||
    (!index.nodes.has(socket) && index.lists.get(socket)?.role !== "items")
  )
    throw Error(t("Choose two sockets in this program."));
  if (
    (source.kind !== "Function" &&
      !hasCounter(source) &&
      contains(index, from, socket)) ||
    contains(index, socket, from)
  )
    throw Error(t("A value cannot depend on itself."));
  let value: Block;
  const loose = index.detached.has(from);
  const destination = available(index, socket);
  if (isBinding(source) || hasCounter(source)) {
    if (destination.get(named(source)) !== source)
      throw Error(
        t("This name is out of scope. Place its declaration before the input."),
      );
    value =
      source.kind === "Function"
        ? callFor(source, true)
        : reference(named(source));
  } else if (isValue(source)) {
    // A nested expression must not bypass the scope check, or silently
    // switch to another variable of the same name when it is reconnected.
    const previous = available(index, from);
    const check = (node: Block) => {
      const key = referenceField(node);
      if (key) {
        const name = named(node, key);
        if (previous.has(name) && previous.get(name) !== destination.get(name))
          throw Error(t("{name} is out of scope at this input.", { name }));
      }
      children(node).forEach(check);
    };
    check(source);
    value = loose ? source : copy(source);
  } else throw Error(t("Use a variable, parameter or expression output."));
  const changed = replaceInput(draft, index, socket, value);
  return { ...changed, loose: changed.loose.filter((p) => p.node.id !== from) };
}

export function detach(draft: Draft, socket: string, scope: string) {
  const index = indexDraft(draft),
    node = index.nodes.get(socket)!;
  const changed = replaceInput(draft, index, socket, number());
  return { ...changed, loose: [...draft.loose, { scope, node }] };
}
