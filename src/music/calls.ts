import { t } from "../i18n/translate.ts";

// Remembers which function called which while a program runs. Time is counted
// in calls: programs are far too quick to be heard at their own pace.

export type Call = {
  /** Which function, by its place in the list. */
  fn: number;
  /** How many others wait for it. */
  depth: number;
  /** After how many calls it began, and how many it took with those inside. */
  start: number;
  length: number;
};

/** About ten minutes at the usual pace. */
export const mostCalls = 4000;

export function callRecorder(count: number, full: () => void) {
  const calls: Call[] = [];
  const open: Call[] = [];
  let done = false;
  const close = (call: Call) =>
    (call.length = Math.max(1, calls.length - call.start));
  return {
    imports: {
      profile_enter(fn: number) {
        if (done) return;
        if (fn < 0 || fn >= count) throw Error(t("Invalid probe index."));
        const call = {
          fn,
          depth: open.length,
          start: calls.length,
          length: 0,
        };
        calls.push(call);
        open.push(call);
        if (calls.length < mostCalls) return;
        done = true;
        open.forEach(close);
        full();
      },
      profile_leave(fn: number) {
        if (done) return;
        // Calls of other threads can be in between.
        const at = open.findLastIndex((call) => call.fn === fn);
        if (at >= 0) close(open.splice(at, 1)[0]);
      },
    },
    /** What was heard so far. exit() leaves functions open. */
    finish() {
      if (!done) open.forEach(close);
      done = true;
      return calls;
    },
  };
}
