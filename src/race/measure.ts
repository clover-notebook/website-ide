import { t, translateMessage } from "../i18n/translate.ts";
import type { Doc, Settings, Workspace } from "../model.ts";
import { jobFor, prepareAlone, runAlone } from "../runtime/runAlone.ts";
import type { Runner } from "../runtime/useRunner.ts";
import { median, type Level, type Result } from "./race.ts";

/** A single round may take this long, in milliseconds. */
const longest = 10_000;
/** Then there are enough rounds, unless some have had too few. */
const enough = 2_500;
const fewestRounds = 3;
const mostRounds = 15;
const mostText = 1_000_000;

export type Entrant = { file: Doc; level: Level };

/**
 * Builds the programs and runs them again and again, one after the other in
 * turns, so that a slow moment of the computer is not the fault of one.
 */
export function measure(
  entrants: Entrant[],
  {
    workspace,
    settings,
    args,
    build,
    tell,
  }: {
    workspace: Workspace;
    settings: Settings;
    args: string[];
    build: Runner["buildAlone"];
    /** How much of the work is done, from 0 to 1. */
    tell: (done: number) => void;
  },
) {
  let closed = false;
  let interrupt = () => {};

  const once = (file: Doc, bytes: Uint8Array<ArrayBuffer>) =>
    new Promise<Result>((resolve) => {
      let output = "";
      const stop = runAlone(jobFor(workspace, file, bytes, args), {
        hear(event) {
          if (event.type === "output")
            output = (output + event.text).slice(0, mostText);
          else if (event.type === "exit")
            finish({ time: event.took ?? 0, output });
          else if (event.type === "failed")
            finish({ problem: translateMessage(event.message) });
        },
      });
      prepareAlone();
      const finish = (result: Result) => {
        clearTimeout(timer);
        stop();
        resolve(result);
      };
      const timer = setTimeout(
        () =>
          finish({
            problem: t("Time limit reached ({limit}s)", {
              limit: longest / 1000,
            }),
          }),
        longest,
      );
      interrupt = () => finish({ problem: "" });
    });

  async function work(): Promise<Result[] | undefined> {
    const results: Result[] = [];
    const programs: (Uint8Array<ArrayBuffer> | undefined)[] = [];
    for (const { file, level } of entrants) {
      const { bytes, problems } = await build(file, {
        settings: { ...settings, optimization: level },
      });
      if (closed) return;
      const error = problems.find(({ severity }) => severity === "error");
      programs.push(bytes);
      results.push(
        bytes
          ? {}
          : {
              problem: error
                ? `${error.file}:${error.line}: ${translateMessage(error.message)}`
                : t("Build failed. See terminal."),
            },
      );
      tell((programs.length / entrants.length) * 0.4);
    }
    const times = entrants.map((): number[] => []);
    const started = performance.now();
    for (let round = 0; round < mostRounds; round++) {
      for (const [i, { file }] of entrants.entries()) {
        const bytes = programs[i];
        if (!bytes || results[i].problem !== undefined) continue;
        const result = await once(file, bytes);
        if (closed) return;
        results[i] = result;
        if (result.time !== undefined) times[i].push(result.time);
        const passed = (performance.now() - started) / enough;
        tell(0.4 + 0.6 * Math.min(1, Math.max(passed, round / mostRounds)));
      }
      if (round + 1 >= fewestRounds && performance.now() - started > enough)
        break;
    }
    return results.map((result, i) =>
      result.time === undefined
        ? result
        : { ...result, time: median(times[i]) },
    );
  }
  return {
    result: work(),
    stop() {
      closed = true;
      interrupt();
    },
  };
}
