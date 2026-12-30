import {
  gold,
  green,
  plain,
  rose,
  sky,
  violet,
  type Grid,
} from "../loading/grid.ts";
import { stars } from "../loading/effects.ts";
import { clamp, noiseAt, smooth } from "../loading/math.ts";
import { basename } from "../paths.ts";
import {
  firstFrom,
  floorHeight,
  windowWidth,
  type Building,
  type City,
  type Place,
  type Square,
} from "./plan.ts";

// Draws one moment of the city, only the part of the street that is on screen.

export type View = {
  /** The first column of the street on screen. */
  left: number;
  time: number;
  selected?: Place;
  /** The file in the editor. */
  open?: string;
  /** Files with mistakes. */
  broken: Set<string>;
  cat: Cat;
  fireworks: Firework[];
};
export type Cat = { x: number; up: number; way: number; walking: boolean };
export type Firework = { x: number; row: number; start: number; seed: number };

/** Rows below the ground: the pavement, the names, the road and the water. */
export const groundRows = (rows: number) => (rows > 34 ? 9 : rows > 24 ? 6 : 4);
/** What the tallest house leaves free above it. */
const skyRows = 6;
export const mostFloors = (rows: number) =>
  Math.floor((rows - groundRows(rows) - skyRows - 3) / floorHeight);

const code = (text: string) => text.charCodeAt(0);

function write(
  grid: Grid,
  column: number,
  row: number,
  text: string,
  light: number,
  tone = plain,
) {
  for (let i = 0; i < text.length; i++) {
    const letter = text.charCodeAt(i);
    // The painter only knows these. A name in another script keeps its place.
    if (letter !== 32)
      grid.put(column + i, row, light, letter < 127 ? letter : 63, tone);
  }
}

function drawMoon(grid: Grid, left: number) {
  const { columns, aspect } = grid;
  const x = columns * 0.8 - left * 0.02;
  const y = 7;
  const radius = 5;
  for (let row = 0; row < 9; row++)
    for (let column = Math.floor(x - 7); column < x + 7; column++) {
      const far = Math.hypot(column - x, row * aspect - y);
      const shade = Math.hypot(column - x + 3.4, row * aspect - y + 0.6);
      if (far < radius && shade > radius * 0.86)
        grid.put(column, row, 0.55 + 0.35 * smooth(4, 8, shade), 0, gold);
    }
}

/** The part of the town that is far away. It moves less than the street. */
function drawDistance(grid: Grid, ground: number, left: number) {
  for (let column = 0; column < grid.columns; column++) {
    const place = column + Math.floor(left * 0.35);
    const house = Math.floor(place / 9);
    const height =
      3 + Math.floor(noiseAt(house * 13 + 5) * (ground - skyRows) * 0.5);
    for (let up = 0; up < height; up++) {
      const lit = noiseAt(place * 31 + up * 7) > 0.93;
      grid.put(
        column,
        ground - 1 - up,
        lit ? 0.3 : 0.1,
        code(lit ? "." : up === height - 1 ? "_" : ":"),
        lit ? gold : plain,
      );
    }
  }
}

const windowTones = {
  function: gold,
  type: sky,
  macro: plain,
  variable: plain,
};

function drawBuilding(
  grid: Grid,
  building: Building,
  index: number,
  ground: number,
  view: View,
) {
  const { file, kind, width, height, across, floors, windows } = building;
  const x = building.left - Math.floor(view.left);
  const top = ground - height;
  const { time, selected } = view;
  const chosen = selected?.building === index;
  const isOpen = view.open === file.id;
  const wall =
    kind === "greenhouse" ? green : kind === "spire" ? violet : plain;
  const light = (chosen ? 0.85 : 0.52) + (isOpen ? 0.12 : 0);

  for (let row = top; row < ground; row++)
    for (let column = x; column < x + width; column++) {
      const side = column === x || column === x + width - 1;
      if (row === top)
        grid.put(column, row, light, code(side ? "+" : "-"), wall);
      else if (side) grid.put(column, row, light, code("|"), wall);
      else {
        // Bricks, which only show a little.
        const brick = noiseAt(column * 17 + row * 131 + index * 7);
        grid.put(
          column,
          row,
          chosen ? 0.14 : 0.07,
          code(brick > 0.8 ? "." : " "),
          wall,
        );
      }
    }

  for (let floor = 0; floor < floors; floor++)
    for (let place = 0; place < across; place++) {
      const number = floor * across + place;
      const column = x + 2 + place * windowWidth;
      const row = top + 1 + floor * floorHeight;
      const lit = windows.get(number);
      if (!lit) {
        write(grid, column, row, "..", 0.16, wall);
        continue;
      }
      const picked = chosen && selected!.window === number;
      // Somebody passes the lamp now and then.
      const flicker =
        noiseAt(number * 3 + index * 91 + Math.floor(time * 0.7) * 13) > 0.97
          ? 0.25
          : 0;
      const tone = lit.name === "main" ? green : windowTones[lit.kind];
      write(
        grid,
        column,
        row,
        picked ? "##" : "[]",
        picked ? 1 : 0.8 - flicker + 0.06 * Math.sin(time + number),
        tone,
      );
    }

  // The door. It is open while the file is.
  const door = x + (width >> 1) - 1;
  write(
    grid,
    door,
    ground - 1,
    isOpen ? "[ ]" : "|_|",
    isOpen ? 1 : 0.5,
    isOpen ? green : wall,
  );

  drawRoof(grid, building, index, x, top, light, wall, time);
  if (view.broken.has(file.id)) {
    // A red light, and smoke.
    const on = Math.sin(time * 4) > 0;
    write(grid, x + 1, top - 1, on ? "@" : "o", on ? 1 : 0.4, rose);
    for (let i = 0; i < 5; i++) {
      const way = (time * 0.35 + i / 5) % 1;
      grid.put(
        Math.round(x + width - 4 + Math.sin(way * 5 + i) * 1.5 + way * 4),
        Math.round(top - 1 - way * 5),
        0.5 * (1 - way),
        code(way < 0.4 ? "o" : way < 0.7 ? "O" : "~"),
      );
    }
  }

  const name = basename(file.name);
  const shown = name.length > width + 2 ? name.slice(0, width) + ".." : name;
  write(
    grid,
    x + Math.floor((width - shown.length) / 2),
    ground + 1,
    shown,
    chosen || isOpen ? 1 : 0.6,
    isOpen ? green : plain,
  );
}

function drawRoof(
  grid: Grid,
  { kind, width }: Building,
  index: number,
  x: number,
  top: number,
  light: number,
  wall: number,
  time: number,
) {
  const middle = x + width / 2;
  if (kind === "spire") {
    for (let up = 1; up <= 3; up++) {
      const half = Math.max(0, Math.round((width / 2) * (0.55 - up * 0.17)));
      grid.put(Math.floor(middle) - half, top - up, light, code("/"), wall);
      grid.put(Math.floor(middle) + half, top - up, light, code("\\"), wall);
    }
    grid.put(Math.floor(middle), top - 3, light, code("|"), wall);
    const blink = Math.sin(time * 1.7 + index) > 0.4;
    grid.put(Math.floor(middle), top - 4, blink ? 1 : 0.4, code("*"), violet);
  } else if (kind === "greenhouse") {
    // A glass roof with a clover under it.
    for (let column = x + 1; column < x + width - 1; column++) {
      const way = (column + 0.5 - middle) / (width / 2);
      const up = 1 + Math.round(2 * Math.sqrt(Math.max(0, 1 - way * way)));
      grid.put(
        column,
        top - up,
        light,
        code(up === 3 ? "_" : way < 0 ? "/" : "\\"),
        wall,
      );
    }
    const sway = Math.sin(time * 0.8 + index) > 0.3 ? 1 : 0;
    const at = Math.floor(middle) - 2 + sway;
    write(grid, at, top - 2, "&%&", 0.8, green);
    grid.put(Math.floor(middle) - 1, top - 1, 0.7, code("|"), green);
  } else if (kind === "house") {
    const half = Math.min(4, Math.floor(width / 2));
    for (let up = 1; up <= half - 1; up++) {
      const inside = Math.round((up * width) / 2 / half);
      grid.put(x + inside, top - up, light, code("/"), wall);
      grid.put(x + width - 1 - inside, top - up, light, code("\\"), wall);
    }
    // The fire is lit.
    for (let i = 0; i < 3; i++) {
      const way = (time * 0.18 + i / 3 + noiseAt(index)) % 1;
      grid.put(
        Math.round(x + width * 0.72 + Math.sin(way * 6 + i) + way * 3),
        Math.round(top - 2 - way * 4),
        0.4 * (1 - way),
        code(way < 0.5 ? "o" : "."),
      );
    }
  } else {
    // A tank or an antenna.
    const at = x + 2 + Math.floor(noiseAt(index * 5 + 2) * (width - 7));
    if (noiseAt(index * 3 + 1) > 0.5) {
      write(grid, at, top - 2, "/^\\", light * 0.8, wall);
      write(grid, at, top - 1, "|_|", light * 0.8, wall);
    } else {
      write(grid, at, top - 2, "\\|/", light * 0.8, wall);
      write(grid, at + 1, top - 1, "|", light * 0.8, wall);
    }
  }
}

function drawSquare(grid: Grid, square: Square, ground: number, view: View) {
  const x = square.left - Math.floor(view.left);
  // A tree, a lamp and the sign of the folder.
  const wind = Math.sin(view.time * 0.9 + square.left) > 0 ? 1 : 0;
  const crown = ["  @%@", " %@&%@", "@&%@&%@", " @%&@%"];
  crown.forEach((text, i) =>
    write(
      grid,
      x + 1 + (i < 2 ? wind : 0),
      ground - 6 + i,
      text,
      0.5 + 0.08 * (3 - i),
      green,
    ),
  );
  write(grid, x + 4, ground - 2, "|", 0.5, plain);
  write(grid, x + 4, ground - 1, "|", 0.5, plain);
  write(grid, x + 11, ground - 5, "(*)", 0.9, gold);
  for (let up = 1; up < 5; up++) write(grid, x + 12, ground - up, "|", 0.4);
  const folder = square.folder ? basename(square.folder) + "/" : "~/";
  write(
    grid,
    x + 1,
    ground + 1,
    folder.length > 14 ? folder.slice(0, 12) + ".." : folder,
    0.95,
    sky,
  );
}

function drawStreet(grid: Grid, ground: number, view: View) {
  const { columns, rows } = grid;
  for (let column = 0; column < columns; column++)
    grid.put(column, ground, 0.45, code("="));
  if (ground + 3 >= rows) return;
  // Cars go both ways, over the whole street.
  const across = columns + 60;
  for (let i = 0; i < 3; i++) {
    const right = i % 2 === 0;
    const way =
      view.time * (9 + i * 3.5) + i * 71 - view.left * (right ? 1 : -1);
    const travelled = ((way % across) + across) % across;
    const x = Math.round(right ? travelled - 20 : columns + 20 - travelled);
    const row = ground + (right ? 3 : 2);
    write(grid, x, row, right ? "[o_o>" : "<o_o]", 0.75, [rose, sky, gold][i]);
    for (let beam = 0; beam < 6; beam++)
      grid.put(
        right ? x + 5 + beam : x - 1 - beam,
        row,
        0.45 * (1 - beam / 6),
        code("-"),
        gold,
      );
  }
}

function drawCat(
  grid: Grid,
  { x, up, way, walking }: Cat,
  ground: number,
  view: View,
) {
  const column = Math.round(x - view.left);
  const row = Math.round(ground - 1 - up);
  const { time } = view;
  const tail = Math.sin(time * (walking ? 9 : 2)) > 0;
  const legs = walking && Math.sin(time * 14) > 0;
  const blink = time % 4.3 < 0.15;
  const eyes = blink ? "-.-" : "o.o";
  const lines =
    way > 0
      ? [
          `${tail ? "/" : "~"}   /\\_/\\`,
          `\\__( ${eyes} )`.replace("( ", "(").replace(" )", ")"),
          legs ? " / \\ | " : " || || ",
        ]
      : [
          `/\\_/\\   ${tail ? "\\" : "~"}`,
          `(${eyes})__/`,
          legs ? "  | / \\" : "  || || ",
        ];
  lines.forEach((text, i) =>
    write(grid, column - 4, row - 2 + i, text, 0.95, plain),
  );
}

function drawFirework(grid: Grid, firework: Firework, view: View) {
  const age = view.time - firework.start;
  const tones = [gold, rose, sky, violet, green];
  const x = firework.x - view.left;
  for (let i = 0; i < 40; i++) {
    const n = firework.seed + i * 17;
    const angle = noiseAt(n) * 6.283;
    const reach = (4 + noiseAt(n + 1) * 9) * (1 - Math.exp(-age * 2.4));
    const light = 1 - age / (1.2 + noiseAt(n + 2) * 0.6);
    if (light > 0)
      grid.put(
        Math.round(x + Math.cos(angle) * reach),
        Math.round(
          firework.row + (Math.sin(angle) * reach) / grid.aspect + age * age,
        ),
        clamp(light),
        code(light > 0.7 ? "*" : light > 0.4 ? "+" : "."),
        tones[(firework.seed + (i % 2)) % tones.length],
      );
  }
}

/** Shows the houses again, upside down and broken by the waves. */
function drawRiver(grid: Grid, ground: number, time: number) {
  const { columns, rows, light, tone } = grid;
  for (let row = ground + 5; row < rows; row++) {
    const deep = row - ground - 5;
    // Windows are in every second row, and these are what shines.
    const from = ground - 3 - deep * 4;
    const shift = Math.sin(row * 1.9 - time * 2.1) * (0.5 + deep * 0.6);
    for (let column = 0; column < columns; column++) {
      const x = Math.round(column + shift);
      const above = x >= 0 && x < columns ? Math.max(0, from) * columns + x : 0;
      const wave = Math.sin(column * 0.23 + row * 2.1 + time * 1.3);
      const value = light[above] * (0.75 - deep * 0.1);
      const broken =
        noiseAt(column * 7 + row + Math.floor(time * 3) * 977) < 0.2;
      if (value > 0.2 && !broken)
        grid.put(column, row, value, code(deep % 2 ? "-" : "~"), tone[above]);
      else grid.put(column, row, 0.06 + 0.1 * clamp(wave), code("~"), sky);
    }
  }
}

export function drawCity(grid: Grid, city: City, view: View) {
  grid.clear();
  const { columns, rows } = grid;
  const below = groundRows(rows);
  const ground = rows - below;
  drawMoon(grid, view.left);
  drawDistance(grid, ground, view.left);
  stars(grid, view.time, ground - 4, plain);
  for (const square of city.squares)
    if (
      square.left + square.width > view.left &&
      square.left < view.left + columns
    )
      drawSquare(grid, square, ground, view);
  drawStreet(grid, ground, view);
  for (let i = firstFrom(city, view.left - 4); i < city.buildings.length; i++) {
    if (city.buildings[i].left > view.left + columns) break;
    drawBuilding(grid, city.buildings[i], i, ground, view);
  }
  for (const firework of view.fireworks) drawFirework(grid, firework, view);
  drawCat(grid, view.cat, ground, view);
  if (below > 5) drawRiver(grid, ground, view.time);
}
