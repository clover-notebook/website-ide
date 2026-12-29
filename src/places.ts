import type { Doc } from "./model.ts";

// The places that someone jumped away from, for going back to them and forward
// again. None of this is saved.

export type Place = {
  // Ids of a file and, in a notebook, of a cell.
  file: string;
  cell?: string;
  // From 1. Missing in a file that is not shown as text.
  line?: number;
  col?: number;
  // The line itself, to find it again after lines were added above it.
  text?: string;
};
export type Trail = { back: Place[]; forward: Place[] };

const most = 50;
export const noTrail: Trail = { back: [], forward: [] };

const samePlace = (a?: Place, b?: Place) =>
  !!a && !!b && a.file === b.file && a.cell === b.cell && a.line === b.line;
const add = (places: Place[], place?: Place) =>
  !place || samePlace(places.at(-1), place)
    ? places
    : [...places, place].slice(-most);

// Before a jump. Whatever was ahead belongs to another way.
export const leave = ({ back }: Trail, from?: Place): Trail => ({
  back: add(back, from),
  forward: [],
});

const sourceOf = ({ file, cell }: Place, files: Doc[]) => {
  const doc = files.find(({ id }) => id === file);
  return cell ? doc?.cells?.find(({ id }) => id === cell)?.source : doc?.source;
};

// The next place in one direction that still exists and is not where the user is
// already, and the trail once they are there.
export function step(
  trail: Trail,
  direction: keyof Trail,
  from: Place | undefined,
  files: Doc[],
): { place: Place; trail: Trail } | undefined {
  const ahead = [...trail[direction]];
  for (let place = ahead.pop(); place; place = ahead.pop()) {
    const source = sourceOf(place, files);
    if (source === undefined) continue;
    const now = whereNow(place, source);
    if (samePlace(now, from)) continue;
    const other = direction === "back" ? "forward" : "back";
    return {
      place: now,
      trail: {
        [direction]: ahead,
        [other]: add(trail[other], from),
      } as Trail,
    };
  }
}

// Where the line is now: the nearest one with the same text, or else the same
// number.
function whereNow(place: Place, source: string): Place {
  const { line, text } = place;
  if (!line || !text?.trim()) return place;
  const lines = source.split("\n");
  if (lines[line - 1] === text) return place;
  let nearest: number | undefined;
  lines.forEach((other, i) => {
    if (
      other === text &&
      (nearest === undefined ||
        Math.abs(i + 1 - line) < Math.abs(nearest - line))
    )
      nearest = i + 1;
  });
  return { ...place, line: nearest ?? Math.min(line, lines.length) };
}
