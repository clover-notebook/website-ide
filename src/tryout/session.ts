import { runAlone, type jobFor } from "../runtime/runAlone.ts";
import type { Answer as Reply } from "../runtime/protocol.ts";
import { readyMark } from "./support.ts";
import { takeAnswers, writeCalls, type Answer, type Given } from "./values.ts";

export type End =
  | { type: "done" }
  /** It crashed or ended the program. */
  | { type: "stopped"; why: string }
  /** It took too long. */
  | { type: "late" };

export type Outcome = {
  /** Fewer than asked for if the end is not "done". */
  answers: Answer[];
  end: End;
  took: number;
};

/** What it prints itself is kept up to here. */
const mostPrinted = 400_000;
/** A program is stopped after 512 KiB of output, so a new one begins earlier. */
const mostHeard = 200_000;

/**
 * Keeps the program with the function open and asks it for answers. After a
 * crash or an endless loop, the next question starts it again.
 */
export class Session {
  readonly job: ReturnType<typeof jobFor>;
  private stopProgram?: () => void;
  private text = "";
  private heard = 0;
  private wasReady = false;
  private give?: (reply: Reply) => void;
  private answers: Answer[] = [];
  private asked?: {
    calls: Given[][];
    sent: boolean;
    end: (end: End) => void;
    began: () => void;
  };

  constructor(job: ReturnType<typeof jobFor>) {
    this.job = job;
  }

  private start() {
    this.text = "";
    this.heard = 0;
    this.wasReady = false;
    this.stopProgram = runAlone(this.job, {
      hear: (event) => {
        if (event.type === "output") this.hear(event.text);
        else if (event.type === "exit" || event.type === "failed") {
          this.close();
          // One that read to the end of its input ends after its answer.
          if (this.wasReady && this.asked && !this.asked.sent)
            return this.start();
          this.finish({
            type: "stopped",
            why: event.type === "failed" ? event.message : "",
          });
        }
      },
      answer: (question) => {
        if (question.type !== "input") return {};
        // The function itself asks for input, of which there is none.
        if (!this.text.endsWith(readyMark)) return { input: null };
        this.text = this.text.slice(0, -1);
        this.wasReady = true;
        return new Promise<Reply>((resolve) => {
          this.give = resolve;
          this.send();
        });
      },
    });
  }

  private hear(text: string) {
    this.heard += text.length;
    this.text += text;
    const { answers, rest } = takeAnswers(this.text);
    this.text = rest;
    this.answers.push(...answers);
    if (this.asked?.sent && this.answers.length >= this.asked.calls.length)
      this.finish({ type: "done" });
    else if (rest.length > mostPrinted) {
      this.close();
      this.finish({ type: "late" });
    }
  }

  private send() {
    if (!this.asked || this.asked.sent || !this.give) return;
    const { give } = this;
    this.give = undefined;
    this.asked.sent = true;
    this.asked.began();
    give({ input: writeCalls(this.asked.calls) });
  }

  private finish(end: End) {
    this.asked?.end(end);
  }

  /** Calls the function once for each of these, in at most so many milliseconds. */
  ask(calls: Given[][], time: number) {
    if (this.heard > mostHeard) this.close();
    return new Promise<Outcome>((resolve) => {
      let timer = 0;
      let start = 0;
      this.answers = [];
      this.asked = {
        calls,
        sent: false,
        // The start of the program is not the fault of the function.
        began: () => {
          start = performance.now();
          timer = window.setTimeout(() => {
            this.close();
            this.finish({ type: "late" });
          }, time);
        },
        end: (end) => {
          clearTimeout(timer);
          this.asked = undefined;
          resolve({
            answers: this.answers,
            end,
            took: start && performance.now() - start,
          });
        },
      };
      if (!this.stopProgram) this.start();
      else this.send();
    });
  }

  /** Closes the program for good, and whoever waits hears that. */
  end() {
    this.close();
    this.finish({ type: "stopped", why: "" });
  }

  private close() {
    this.stopProgram?.();
    this.stopProgram = undefined;
    this.give = undefined;
  }
}

/** So many values are asked for at once, which keeps the output small. */
const batch = 100;
const mostCrashes = 8;

/**
 * The answers for many values of one parameter. A value that crashes the
 * function has none. After so many milliseconds, the rest is left out.
 */
export async function askForMany(
  session: Session,
  callFor: (value: number) => Given[],
  values: number[],
  time: number,
  isOutdated: () => boolean,
) {
  const answers: (Answer | undefined)[] = [];
  let left = time;
  let crashes = 0;
  while (answers.length < values.length && left > 0) {
    if (isOutdated()) return;
    const asked = values.slice(answers.length, answers.length + batch);
    const outcome = await session.ask(asked.map(callFor), left);
    left -= outcome.took;
    answers.push(...outcome.answers);
    if (outcome.end.type === "done") continue;
    answers.push(undefined);
    if (outcome.end.type === "late" || ++crashes > mostCrashes) break;
  }
  return isOutdated() ? undefined : answers;
}

/** Works on one question at a time. Of those that wait, only the last counts. */
export class Latest<Question> {
  private next?: { question: Question };
  private busy = false;
  private readonly work: (
    question: Question,
    isOutdated: () => boolean,
  ) => Promise<void>;

  constructor(work: Latest<Question>["work"]) {
    this.work = work;
  }

  async ask(question: Question) {
    this.next = { question };
    if (this.busy) return;
    this.busy = true;
    while (this.next) {
      const { question } = this.next;
      this.next = undefined;
      await this.work(question, () => !!this.next);
    }
    this.busy = false;
  }
}
