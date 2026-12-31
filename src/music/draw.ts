import {
  gold,
  green,
  plain,
  rose,
  sky,
  violet,
  type Grid,
} from "../loading/grid.ts";
import { clamp, noiseAt } from "../loading/math.ts";
import { places, type Score } from "./score.ts";

// Draws the notes on a roll that runs to the left, past the keys that play
// them. High notes are at the top.

export type RollView = {
  /** In calls. */
  time: number;
  muted: Set<number>;
  /** Nothing plays, so nothing sparkles. */
  still: boolean;
  /** A function whose notes stand out. */
  marked?: number;
};
const tones = [green, sky, gold, rose, violet];
export const toneOf = ({ voices }: Score, fn: number) =>
  voices[fn].name === "main" ? plain : tones[fn % tones.length];
const code = (text: string) => text.charCodeAt(0);

/** Columns for one call. */
export const stepWidth = 3;
export const keysWidth = 7;
/** Where notes are played. */
export const nowColumn = (columns: number) =>
  keysWidth + Math.floor((columns - keysWidth) * 0.22);
const rowOf = (grid: Grid, place: number) =>
  Math.round((1 - (place + 0.5) / places) * (grid.rows - 1));

export const timeAt = (columns: number, time: number, column: number) =>
  time + (column - nowColumn(columns)) / stepWidth;

export function drawRoll(grid: Grid, score: Score, view: RollView) {
  grid.clear();
  const { columns, rows } = grid;
  const { time, muted, still, marked } = view;
  const now = nowColumn(columns);
  // Thin lines, and one that is stronger for every eight calls.
  for (let place = 0; place < places; place += 5)
    for (let column = keysWidth; column < columns; column += 2)
      grid.put(column, rowOf(grid, place), 0.1, code("-"), plain);
  const first = timeAt(columns, time, keysWidth);
  const last = timeAt(columns, time, columns);
  for (let at = Math.ceil(first / 8) * 8; at < last; at += 8)
    if (at >= 0 && at <= score.length)
      for (let row = 0; row < rows; row += 2)
        grid.put(
          Math.round(now + (at - time) * stepWidth),
          row,
          0.13,
          code(":"),
          plain,
        );

  const struck = new Map<number, { light: number; tone: number }>();
  // Long ones can have begun far to the left: the calls that wait for others.
  const until = Math.min(score.notes.length, Math.ceil(last));
  for (let i = 0; i < until; i++) {
    const note = score.notes[i];
    if (note.start + note.length < first) {
      // Everything inside of it is over too.
      i = note.start + note.length - 1;
      continue;
    }
    const row = rowOf(grid, note.place);
    const from = Math.round(now + (note.start - time) * stepWidth);
    const to = Math.round(
      now + (note.start + note.length - time) * stepWidth - 1,
    );
    const sounds = note.start <= time && note.start + note.length > time;
    const silent = muted.has(note.fn);
    const tone = silent ? plain : toneOf(score, note.fn);
    const age = time - note.start;
    const fresh = sounds && !still ? Math.exp(-age * 0.9) : 0;
    const faded = marked !== undefined && marked !== note.fn;
    const light = silent
      ? 0.14
      : faded
        ? 0.2
        : sounds
          ? 0.62 + 0.38 * fresh
          : note.start > time
            ? 0.5
            : 0.3;
    // Those that wait are only a line, so that the melody stands out.
    for (let column = Math.max(keysWidth, from); column < to; column++)
      grid.put(
        column,
        row,
        column < from + stepWidth - 1 ? light : light * 0.55,
        code(column < from + stepWidth - 1 ? "#" : "="),
        tone,
      );
    if (!sounds || silent) continue;
    struck.set(row, { light: 0.6 + 0.4 * fresh, tone });
    if (still || age > 1.6) continue;
    for (let spark = 0; spark < 7; spark++) {
      const n = note.start * 13 + spark * 7;
      const way = age * (0.5 + noiseAt(n) * 0.8);
      const angle = (noiseAt(n + 1) - 0.5) * 3;
      grid.put(
        Math.round(now + Math.cos(angle) * way * 7),
        Math.round(row + Math.sin(angle) * way * 3),
        clamp(1 - way / 1.3),
        code("*+.'"[Math.min(3, Math.floor(way * 3))]),
        tone,
      );
    }
  }

  for (let row = 0; row < rows; row++) {
    const key = struck.get(row);
    if (!key) grid.put(now, row, 0.3, code("|"), plain);
    const texts = key ? "[#####>" : row % 2 ? "[####| " : "[    | ";
    for (let i = 0; i < keysWidth; i++)
      grid.put(
        i,
        row,
        key ? key.light : 0.22,
        texts.charCodeAt(i),
        key?.tone ?? plain,
      );
  }
}
