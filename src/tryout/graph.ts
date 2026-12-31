import type { NumberShape, Shape } from "./shapes.ts";

// How a graph divides its space, without drawing it.

export type Point = { x: number; y?: number };

/**
 * The least and the greatest answer that the graph has room for. Where a function
 * grows without end far away, such as `exp`, everything else would be one flat
 * line. Then what is near the value counts, and the rest leaves the graph.
 */
export function heightsOf(points: Point[], now: number, width: number) {
  const within = (distance: number) => {
    let low = Infinity,
      high = -Infinity;
    for (const { x, y } of points)
      if (
        y !== undefined &&
        Number.isFinite(y) &&
        Math.abs(x - now) <= distance
      ) {
        low = Math.min(low, y);
        high = Math.max(high, y);
      }
    return { low, high, size: high - low };
  };
  let range = within(Infinity);
  if (range.low > range.high) return;
  for (const part of [4, 8]) {
    const near = within(width / part);
    if (!(near.size > 0 && range.size > 8 * near.size)) break;
    range = near;
  }
  const { low, high } = range;
  return low === high ? { low: low - 1, high: high + 1 } : { low, high };
}

/** Round numbers between two others, about as many as wanted. */
export function ticksIn(
  from: number,
  to: number,
  wanted: number,
  whole: boolean,
) {
  const rough = (to - from) / wanted;
  if (!(rough > 0) || !Number.isFinite(rough)) return [];
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = Math.max(
    whole ? 1 : 0,
    power * ([1, 2, 5].find((part) => part * power >= rough) ?? 10),
  );
  const ticks: number[] = [];
  for (let i = Math.ceil(from / step - 1e-9); i * step <= to + step * 1e-9; i++)
    ticks.push(Number((i * step).toPrecision(12)) + 0);
  return ticks;
}

/** The names of all values, where there are only a few: false and true, or an enum. */
export function namesOf(shape: Shape | undefined) {
  if (shape?.kind !== "number") return;
  if (shape.truth)
    return [
      { name: "false", value: 0 },
      { name: "true", value: 1 },
    ];
  return shape.choices && shape.choices.length <= 8 ? shape.choices : undefined;
}

/** Whether each value stands apart from the next, so that all can be seen. */
export const showsDots = (shape: NumberShape, points: Point[]) =>
  !shape.real && points.length < 60;

/** Parts of a line, divided where there is no answer. */
export function piecesOf(points: Point[]) {
  const pieces: { x: number; y: number }[][] = [[]];
  for (const { x, y } of points)
    if (y !== undefined && Number.isFinite(y)) pieces.at(-1)!.push({ x, y });
    else if (pieces.at(-1)!.length) pieces.push([]);
  return pieces.filter((piece) => piece.length);
}

/** Each answer counts from halfway to the value before until halfway to the next. */
export function stairsOf(points: Point[], from: number, to: number) {
  return points.flatMap(({ x, y }, i) =>
    y === undefined
      ? []
      : [
          {
            y,
            from: i ? (points[i - 1].x + x) / 2 : Math.min(from, x),
            to:
              i < points.length - 1
                ? (x + points[i + 1].x) / 2
                : Math.max(to, x),
          },
        ],
  );
}
