// The rules of a race: what was measured becomes the time that each runner
// needs on screen. Nothing here is made up, only slowed down.

export type Level = "0" | "1" | "2" | "3" | "s";
export const levels: Level[] = ["0", "1", "2", "3", "s"];
export const mostRunners = 5;

export type Result = {
  /** In milliseconds, the middle of all rounds. */
  time?: number;
  output?: string;
  problem?: string;
};

export function median(times: number[]) {
  const sorted = times.toSorted((a, b) => a - b);
  const half = sorted.length >> 1;
  return sorted.length % 2
    ? sorted[half]
    : (sorted[half - 1] + sorted[half]) / 2;
}

/** How long the slowest one runs on screen, in seconds. */
export const longestRun = 7;
/** Shorter times say more about the browser's clock than about a program. */
export const shortest = 1;

/** The seconds that each runner needs for the whole way. */
export function runningTimes(results: Result[]) {
  const slowest = Math.max(...results.map(({ time }) => time ?? 0));
  return results.map(({ time }) =>
    time === undefined
      ? undefined
      : slowest
        ? Math.max(0.25, (time / slowest) * longestRun)
        : longestRun,
  );
}

/** The place of each runner, from 1. Those as good as equal share one. */
export function placesOf(results: Result[]) {
  return results.map(({ time }) =>
    time === undefined
      ? undefined
      : 1 +
        results.filter(
          (other) => other.time !== undefined && other.time < time * 0.97,
        ).length,
  );
}

/** Whether all that arrived printed the same. */
export function sameOutput(results: Result[]) {
  const texts = results.flatMap(({ time, output }) =>
    time === undefined ? [] : [output ?? ""],
  );
  return texts.every((text) => text === texts[0]);
}
