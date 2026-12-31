import type { NumberShape } from "./shapes.ts";
import type { Comparison } from "./read.ts";

// Where a graph begins and ends. The desktop app has the same rules.

export type Range = { from: number; to: number; step?: number };

export const usualPoints = 161;
export const mostPoints = 1000;
/** Larger ones are limits of a type more often than places of interest. */
const largestCompared = 1_000_000;

/** One that shows the value, and everything that the function compares it with. */
export function automaticRange(
  value: number,
  shape: NumberShape,
  comparisons: Comparison[],
): Range {
  if (shape.truth) return { from: 0, to: 1 };
  if (shape.choices) {
    const values = shape.choices.map((choice) => choice.value);
    const from = Math.min(...values);
    return { from, to: Math.max(from + 1, ...values) };
  }
  const far = Math.abs(value);
  let from = 0,
    to = Math.max(2 * far, 20);
  if (shape.real) [from, to] = far <= 10 ? [-10, 10] : [-2 * far, 2 * far];
  else if (value < 0) from = -to;
  for (const { sign, number } of comparisons) {
    if (Math.abs(number) > largestCompared) continue;
    if (number > 0.8 * to) to = number * 1.5;
    if (number < 0 && number < 0.8 * from) from = number * 1.5;
    if (!shape.real && number <= 0 && /^<=?$/.test(sign))
      from = Math.min(from, -to);
  }
  if (shape.unsigned) from = Math.max(0, from);
  return shape.real
    ? { from, to }
    : { from: Math.floor(from), to: Math.ceil(to) };
}

/** Shows more or less, and what is at `center` stays where it is. */
export function zoomRange(
  { from, to }: Range,
  center: number,
  factor: number,
  shape: NumberShape,
): Range {
  let low = center - (center - from) * factor;
  let high = center + (to - center) * factor;
  if (shape.unsigned) low = Math.max(0, low);
  if (!shape.real) [low, high] = [Math.round(low), Math.round(high)];
  const least = shape.real ? 1e-6 : 4;
  return high - low >= least && high - low < 1e12
    ? { from: tidy(low, high - low), to: tidy(high, high - low) }
    : { from, to };
}

/** With as many digits as a hand can choose in a range of this size. */
export function tidy(value: number, size: number) {
  const digits = Math.min(12, Math.max(0, 3 - Math.floor(Math.log10(size))));
  // Without a zero below zero.
  return Number(value.toFixed(digits)) + 0;
}

/** All values of the graph, and the step if it had to be larger than wanted. */
export function valuesIn({ from, to, step }: Range, shape: NumberShape) {
  if (shape.truth) return { values: [0, 1] };
  if (shape.choices) return { values: shape.choices.map(({ value }) => value) };
  const size = to - from;
  const least = shape.real ? 0 : 1;
  const wanted = step || Math.max(least, size / (usualPoints - 1));
  const used = Math.max(least, wanted, size / (mostPoints - 1));
  const values: number[] = [];
  // Counted, because adding a step again and again adds its mistakes.
  const count = Math.floor(size / used + 1e-9);
  for (let i = 0; i <= count; i++) {
    const value = Number((from + i * used).toPrecision(14));
    values.push(shape.real ? value : Math.round(value));
  }
  if (!step && values.at(-1) !== to) values.push(to);
  return {
    values: [...new Set(values)],
    larger: step && used > step * 1.000001 ? used : undefined,
  };
}
