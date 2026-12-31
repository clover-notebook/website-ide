import { t, translateMessage } from "../i18n/translate.ts";
import type { Doc, Workspace } from "../model.ts";
import { profileSource } from "../runtime/profiler.ts";
import { jobFor, runAlone } from "../runtime/runAlone.ts";
import type { Runner } from "../runtime/useRunner.ts";
import { programPath } from "../workspace.ts";
import type { Call } from "./calls.ts";
import { scoreOf, type Score } from "./score.ts";

/** A program that waits or calculates may never call enough functions. */
const longest = 10_000;

/** Runs a copy of the program that tells which functions are called. */
export function listen(
  file: Doc,
  workspace: Workspace,
  args: string[],
  build: Runner["buildAlone"],
) {
  let end = () => {};
  let closed = false;
  async function work(): Promise<Score> {
    const { code, sites } = profileSource(
      file.source,
      programPath(file),
      false,
    );
    const { bytes, problems } = await build(file, { code });
    if (!bytes) {
      const error = problems.find(({ severity }) => severity === "error");
      throw Error(
        error
          ? `${error.file}:${error.line}: ${translateMessage(error.message)}`
          : t("Build failed. See terminal."),
      );
    }
    if (closed) return scoreOf([], sites);
    const calls = await new Promise<Call[]>((resolve, reject) => {
      const stop = runAlone(
        { ...jobFor(workspace, file, bytes, args), music: sites.length },
        {
          hear(event) {
            // Comes before the end, also when the program crashes.
            if (event.type === "calls") finish(() => resolve(event.calls));
            else if (event.type === "failed")
              finish(() => reject(Error(translateMessage(event.message))));
          },
          // Its pictures are not on show, so they need no time.
          answer: (question) =>
            question.type === "input"
              ? { input: null }
              : { controls: { x: 0, y: 0, keys: [], buttons: 0 } },
        },
      );
      const timer = setTimeout(
        () =>
          finish(() =>
            reject(
              Error(
                t("Time limit reached ({limit}s)", { limit: longest / 1000 }),
              ),
            ),
          ),
        longest,
      );
      const finish = (then: () => void) => {
        clearTimeout(timer);
        stop();
        then();
      };
      end = () => finish(() => resolve([]));
    });
    return scoreOf(calls, sites);
  }
  return {
    result: work(),
    stop() {
      closed = true;
      end();
    },
  };
}
