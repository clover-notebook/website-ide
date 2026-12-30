import type { FoundName } from "../editor/names.ts";
import { isHeader, isNotebook, isSource } from "../language.ts";
import type { Doc } from "../model.ts";
import { basename, dirname } from "../paths.ts";

// Turns a workspace into a street of houses: one for each file, as high as the
// file is long, with a lit window for each function. Measured in characters,
// from the left end of the street and up from the ground.

export type Lit = {
  name: string;
  kind: FoundName["kind"];
  line: number;
  cell?: string;
};
export type Kind = "tower" | "spire" | "greenhouse" | "house";
export type Building = {
  file: Doc;
  kind: Kind;
  left: number;
  width: number;
  /** Rows up to the roof, without what stands on it. */
  height: number;
  /** Windows beside each other, and how many rows of them. */
  across: number;
  floors: number;
  /** What is behind each lit window, by its place: left to right, top first. */
  windows: Map<number, Lit>;
};
/** Between the houses of two folders, with a sign for the next one. */
export type Square = { left: number; width: number; folder: string };
export type City = { buildings: Building[]; squares: Square[]; width: number };

const gap = 3;
const squareWidth = 17;
/** A window with the wall beside it. */
export const windowWidth = 3;
/** A row of windows with the wall below it. */
export const floorHeight = 2;
const longestName = 18;

const kindOf = ({ name }: Doc): Kind =>
  isNotebook(name)
    ? "greenhouse"
    : isHeader(name)
      ? "spire"
      : isSource(name)
        ? "tower"
        : "house";

const lengthOf = ({ cells, source, bytes }: Doc) =>
  bytes
    ? bytes.length / 40
    : (cells ? cells.map((cell) => cell.source).join("\n") : source).split("\n")
        .length;

/** Twice as high needs four times the lines, or long files would be all there is. */
const floorsFor = (lines: number) => Math.sqrt(lines) / 2.6;

function build(
  file: Doc,
  names: Lit[],
  left: number,
  most: number,
  stretch: number,
): Building {
  const kind = kindOf(file);
  const lines = lengthOf(file);
  const room = Math.min(basename(file.name).length, longestName);
  const highest = kind === "house" ? 2 : most;
  let floors = Math.max(
    1,
    Math.min(highest, Math.round(floorsFor(lines) * stretch)),
  );
  let across = Math.max(
    kind === "spire" ? 2 : 3,
    Math.ceil(room / windowWidth),
    Math.min(8, Math.round(2 + Math.sqrt(lines) / 9)),
  );
  // Every function gets a window: first more floors, then a wider house.
  floors = Math.min(
    highest,
    Math.max(floors, Math.ceil(names.length / across)),
  );
  across = Math.max(across, Math.ceil(names.length / floors));
  const places = across * floors;
  return {
    file,
    kind,
    left,
    width: across * windowWidth + 3,
    height: floors * floorHeight + 3,
    across,
    floors,
    // In their order, and spread over the whole house.
    windows: new Map(
      names.map((name, i) => [
        Math.floor(((i + 0.5) * places) / names.length),
        name,
      ]),
    ),
  };
}

/** `most` is how many floors fit on the screen. */
export function planCity(
  files: Doc[],
  names: (Lit & { doc: Doc })[],
  most: number,
): City {
  const byFile = new Map<Doc, Lit[]>();
  for (const { doc, ...name } of names) {
    if (name.kind !== "function" && name.kind !== "type") continue;
    const list = byFile.get(doc);
    if (list) list.push(name);
    else byFile.set(doc, [name]);
  }
  for (const list of byFile.values())
    if (!list[0].cell) list.sort((a, b) => a.line - b.line);
  const order = new Intl.Collator(undefined, { numeric: true }).compare;
  const folders = new Map<string, Doc[]>();
  for (const file of files) {
    const folder = dirname(file.name);
    folders.set(folder, [...(folders.get(folder) ?? []), file]);
  }
  const city: City = { buildings: [], squares: [], width: 0 };
  // Small projects use the height of the screen too.
  const tallest = files.reduce(
    (most, file) =>
      kindOf(file) === "house"
        ? most
        : Math.max(most, floorsFor(lengthOf(file))),
    1,
  );
  const stretch = Math.min(1.8, Math.max(1, (most * 0.85) / tallest));
  let left = 0;
  for (const folder of [...folders.keys()].sort(order)) {
    city.squares.push({ left, width: squareWidth, folder });
    left += squareWidth;
    for (const file of folders
      .get(folder)!
      .toSorted((a, b) => order(a.name, b.name))) {
      const building = build(
        file,
        byFile.get(file) ?? [],
        left,
        Math.max(1, most),
        stretch,
      );
      city.buildings.push(building);
      left += building.width + gap;
    }
  }
  city.width = left + squareWidth - gap;
  return city;
}

/** The first building that reaches past this place, without looking at all. */
export function firstFrom({ buildings }: City, place: number) {
  let low = 0;
  let high = buildings.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (buildings[middle].left + buildings[middle].width > place) high = middle;
    else low = middle + 1;
  }
  return low;
}

export type Place = { building: number; window?: number };

/** What is at a place, with `up` counted from the ground. */
export function placeAt(city: City, x: number, up: number): Place | undefined {
  const index = firstFrom(city, x);
  const building = city.buildings[index];
  // The name is below the ground.
  if (!building || x < building.left || up < -2 || up >= building.height + 2)
    return;
  const column = Math.floor((x - building.left - 1.5) / windowWidth);
  const floor = Math.floor((building.height - 1 - up) / floorHeight);
  const window = floor * building.across + column;
  // The walls belong to the nearest window, which is easier to hit with a finger.
  return column >= 0 &&
    column < building.across &&
    floor >= 0 &&
    floor < building.floors &&
    building.windows.has(window)
    ? { building: index, window }
    : { building: index };
}

/** Where an arrow key leads: along the street, or through the lit windows. */
export function step(city: City, from: Place, key: string): Place {
  const { building } = from;
  const last = city.buildings.length - 1;
  if (key === "ArrowLeft") return { building: Math.max(0, building - 1) };
  if (key === "ArrowRight") return { building: Math.min(last, building + 1) };
  if (key === "Home") return { building: 0 };
  if (key === "End") return { building: last };
  const lit = [...city.buildings[building].windows.keys()];
  const up = key === "ArrowUp";
  // From the house itself, either the first window or the last one.
  const at =
    from.window === undefined
      ? up
        ? lit.length
        : -1
      : lit.indexOf(from.window);
  const next = lit[at + (up ? -1 : 1)];
  return next === undefined && up ? from : { building, window: next };
}
