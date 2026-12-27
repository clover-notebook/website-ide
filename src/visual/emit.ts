import { matchItems } from "../matchItems.ts";
import { isBody, type Block, type Field, type Group } from "./model.ts";

export function fieldText(part: Field) {
  // Replacing 1 in x-1 with a negative value must not form the -- token.
  if (part.control === "number" && /^[+-]/.test(part.text))
    return "(" + part.text + ")";
  return part.control === "text" ? JSON.stringify(part.text) : part.text;
}

// Where the own text of a block is in the emitted source.
export type Place = { node: Block; part: number; text: string; from: number };

// The same renderer supplies previews, node captions and the final patch.
// Only new or structurally changed groups need any layout decisions.
export function emit(node: Block, indent = 4, places?: Place[]): string {
  const pad = (depth: number) => " ".repeat(indent * depth);
  const output: string[] = [];
  let length = 0;
  function write(text: string) {
    output.push(text);
    length += text.length;
  }
  function list(part: Group, depth: number) {
    const { items, gaps } = part;
    if (part.braces === "single" && items.length === 1)
      return render(items[0], depth);
    const braced = part.braces === "braced";
    const inside = depth + Number(braced);
    if (braced) write("{");
    if (gaps && gaps.length === items.length + 1) {
      write(gaps[0]);
      items.forEach((child, i) => {
        render(child, inside);
        write(gaps[i + 1]);
      });
    } else {
      const body = isBody(part);
      const line = "\n" + pad(inside);
      const separator = body ? line : (part.separator ?? ", ");
      if (body && braced && items.length) write(line);
      items.forEach((child, i) => {
        if (i) write(separator);
        render(child, inside);
      });
      if (!items.length) write((!body && part.empty) || "");
      else if (body) write(braced ? "\n" + pad(depth) : "\n");
    }
    if (braced) write("}");
  }
  function render(block: Block, depth: number) {
    block.parts.forEach((part, i) => {
      if (typeof part !== "string" && part.tag === "input")
        return render(part.value, depth);
      if (typeof part !== "string" && part.tag === "group")
        return list(part, depth);
      const text = typeof part === "string" ? part : fieldText(part);
      places?.push({ node: block, part: i, text, from: length });
      write(text);
    });
  }
  render(node, 0);
  return output.join("");
}

export type ReviewColumn = {
  lines: string[];
  changes: { start: number; end: number }[];
};

// Store the line endings with the lines. A blank line or a missing final
// newline is a real edit, and concatenating the pieces recovers the source.
function column(source: string): ReviewColumn {
  return { lines: source.match(/[^\n]*\n|[^\n]+$/g) ?? [], changes: [] };
}

export function changedLines(before: string, after: string) {
  const original = column(before);
  const generated = column(after);
  if (before !== after) {
    const matches = matchItems(original.lines, generated.lines);
    let left = 0,
      right = 0;
    function record(i: number, j: number) {
      if (i !== left || j !== right) {
        original.changes.push({ start: left, end: i });
        generated.changes.push({ start: right, end: j });
      }
      left = i + 1;
      right = j + 1;
    }
    matches.forEach((j, i) => {
      if (j >= 0) record(i, j);
    });
    record(original.lines.length, generated.lines.length);
  }
  return { original, generated };
}
