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
import { clamp, noiseAt } from "../loading/math.ts";
import { animals, animalWidth } from "./animals.ts";

export type Lane = {
  animal: number;
  label: string;
  /** How far on the way, from 0 to 1. */
  progress: number;
  /** What stands behind the finish, once it is there. */
  time?: string;
  place?: number;
  /** It could not run. */
  out?: boolean;
  /** When somebody cheered for it last. */
  cheered?: number;
};
export type RaceView = {
  time: number;
  lanes: Lane[];
  phase: "waiting" | "measuring" | "ready" | "running" | "over";
  /** Seconds since the race started or ended. */
  since: number;
};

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
    if (letter !== 32)
      grid.put(
        Math.round(column) + i,
        Math.round(row),
        light,
        letter < 127 ? letter : 63,
        tone,
      );
  }
}

const crowdRows = 4;
export const laneHeight = 6;
/** The first row of a lane, and how high each is. */
export function laneAt(rows: number, count: number, index: number) {
  const room = rows - crowdRows - 1;
  const height = Math.min(9, Math.max(4, Math.floor(room / count)));
  const top = crowdRows + Math.max(1, (room - height * count) >> 1);
  return { top: top + index * height, height };
}
const start = 2;
const finishAt = (columns: number) => columns - (columns > 90 ? 16 : 11);

function drawCrowd(grid: Grid, { time, phase }: RaceView) {
  const loud = phase === "running" || phase === "over";
  for (let i = 0; i * 4 < grid.columns; i++) {
    const own = noiseAt(i * 3 + 1);
    const up = loud && Math.sin(time * (7 + own * 5) + own * 9) > 0;
    const tone = [plain, gold, rose, sky, violet, green][
      Math.floor(noiseAt(i * 5) * 6)
    ];
    const text = up ? "\\o/" : own > 0.5 ? " o " : "/o\\";
    write(grid, i * 4, up ? 1 : 2, text, loud ? 0.6 : 0.35, tone);
    write(grid, i * 4, up ? 2 : 3, up ? " | " : "(_)", 0.3, tone);
  }
  for (let column = 0; column < grid.columns; column++)
    grid.put(column, crowdRows, 0.35, code("="), plain);
}

function drawLane(grid: Grid, view: RaceView, index: number) {
  const { time, phase } = view;
  const lane = view.lanes[index];
  const { top, height } = laneAt(grid.rows, view.lanes.length, index);
  const { tone, frames, bounce } = animals[lane.animal];
  const ground = top + height - 1;
  const finish = finishAt(grid.columns);
  const running = phase === "running" && lane.progress < 1 && !lane.out;

  // Grass, and the way that was already run.
  for (let column = 0; column < grid.columns; column++) {
    const grass = noiseAt(column * 7 + index * 131);
    grid.put(
      column,
      ground,
      0.2 + grass * 0.15,
      code(grass > 0.9 ? '"' : grass > 0.75 ? "," : "_"),
      green,
    );
  }
  for (let row = top; row < ground; row++)
    for (let i = 0; i < 2; i++)
      grid.put(finish + i, row, (row + i) % 2 ? 0.6 : 0.14, code("#"), plain);
  if (height > 4) write(grid, start, top, lane.label, 0.55, tone);

  const x = start + lane.progress * (finish - start - animalWidth + 2);
  let y = ground - 3;
  if (running) y -= Math.abs(Math.sin(time * 9)) * bounce;
  // A cheer makes it jump, but nobody gets faster by it.
  const cheer = lane.cheered === undefined ? 9 : time - lane.cheered;
  if (cheer < 0.6) y -= Math.sin((cheer / 0.6) * Math.PI) * 2;
  const winner = phase === "over" && lane.place === 1;
  if (winner) y -= Math.abs(Math.sin(time * 6)) * 1.4;
  const pace = running ? 11 : phase === "measuring" ? 5 : 1.2;
  const picture = frames[Math.floor(time * pace + index * 0.4) % 2];
  picture.forEach((line, i) =>
    write(
      grid,
      x,
      y + i,
      lane.out && i === 1 ? line.replace(/[o^@-](?=\W*$)/, "x") : line,
      lane.out ? 0.35 : 0.95,
      tone,
    ),
  );
  if (running)
    for (let i = 0; i < 6; i++) {
      const way = (time * 2.4 + i / 6) % 1;
      grid.put(
        Math.round(x - 1 - way * 7),
        Math.round(
          ground - 1 - noiseAt(i + Math.floor(time * 2.4) * 7) * 2 * way,
        ),
        0.55 * (1 - way),
        code(way < 0.5 ? "o" : "."),
        plain,
      );
    }
  if (cheer < 1.2)
    for (let i = 0; i < 3; i++)
      write(
        grid,
        x + 2 + i * 3,
        y - 1 - cheer * (2 + i),
        "<3",
        clamp(1.2 - cheer),
        rose,
      );
  if (lane.time && (lane.progress >= 1 || lane.out)) {
    write(grid, finish + 3, ground - 2, lane.time, 1, tone);
    if (lane.place)
      write(
        grid,
        finish + 3,
        ground - 3,
        lane.place === 1 ? "* 1 *" : `  ${lane.place}`,
        lane.place === 1 ? 1 : 0.6,
        lane.place === 1 ? gold : plain,
      );
  }
}

// Large enough to read from the last row.
const digits: Record<string, string[]> = {
  3: ["####", "   #", " ###", "   #", "####"],
  2: ["####", "   #", "####", "#   ", "####"],
  1: ["  # ", " ## ", "  # ", "  # ", " ###"],
};

export function drawRace(grid: Grid, view: RaceView) {
  grid.clear();
  stars(grid, view.time, 2, plain, 0.97);
  drawCrowd(grid, view);
  view.lanes.forEach((_, index) => drawLane(grid, view, index));
  if (view.phase === "ready") {
    const number = digits[3 - Math.floor(view.since / 0.6)];
    number?.forEach((line, i) =>
      [...line].forEach((letter, column) => {
        if (letter === "#")
          write(
            grid,
            grid.columns / 2 - 6 + column * 3,
            grid.rows / 2 - 3 + i,
            "###",
            1 - (view.since % 0.6) * 0.9,
            gold,
          );
      }),
    );
  }
  // Paper snow for whoever won.
  if (view.phase === "over" && view.since < 6)
    for (let i = 0; i < 70; i++) {
      const fall = view.since * (4 + noiseAt(i) * 7) - noiseAt(i + 99) * 9;
      const column =
        noiseAt(i * 3) * grid.columns + Math.sin(view.time * 3 + i) * 2;
      if (fall > 0)
        grid.put(
          Math.round(column),
          Math.round(fall),
          clamp((6 - view.since) / 1.5) * 0.9,
          code("*'+~o"[i % 5]),
          [gold, rose, sky, violet, green][i % 5],
        );
    }
}
