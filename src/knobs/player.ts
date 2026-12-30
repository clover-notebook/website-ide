import type { Chart } from "../charts.ts";
import { t, translateMessage } from "../i18n/translate.ts";
import type { Language } from "../language.ts";
import type { Picture } from "../media.ts";
import type { Series } from "../model.ts";
import type { Problem } from "../notebook.ts";
import type { AloneHost } from "../runtime/runAlone.ts";
import { err, type Controls, type Frame } from "../runtime/protocol.ts";
import { askingSource, withoutCalls, type Turnable } from "./numbers.ts";

// Runs a program again whenever one of its numbers has another value. A program
// that draws a window goes on instead and gets the new value in the middle.

export type Shown = {
  text: string;
  problem?: string;
  series: Series[];
  charts: Chart[];
  pictures: Picture[];
  frame?: Frame;
};
export type PlayerState = "building" | "running" | "done";
type Built = { bytes?: Uint8Array<ArrayBuffer>; problems: Problem[] };
type Host = {
  build: (code: string) => Promise<Built>;
  start: (
    bytes: Uint8Array<ArrayBuffer>,
    values: number[],
    host: AloneHost,
  ) => () => void;
  controls: () => Controls;
  show: (shown: Shown) => void;
  tell: (state: PlayerState) => void;
};

// A program without a window that takes longer shows what it has so far.
const patience = 250;
// And one that never ends has to stop.
const longest = 10_000;
const mostText = 100_000;

export class Player {
  private values: number[] = [];
  // What the last build has in its text.
  private built?: { bytes: Uint8Array<ArrayBuffer>; values: number[] };
  private changed = false;
  private working = false;
  private closed = false;
  // Ends the wait for the program that runs, because there is something newer.
  private interrupt?: () => void;
  private source: string;
  private numbers: Turnable[];
  private fileName: string;
  private language: Language;
  private host: Host;

  constructor(
    program: {
      source: string;
      numbers: Turnable[];
      fileName: string;
      language: Language;
    },
    host: Host,
  ) {
    this.source = program.source;
    this.numbers = program.numbers;
    this.fileName = program.fileName;
    this.language = program.language;
    this.host = host;
  }

  turn(values: number[]) {
    this.values = values;
    this.changed = true;
    this.interrupt?.();
    void this.work();
  }
  close() {
    this.closed = true;
    this.interrupt?.();
  }

  private needsBuild() {
    const { built, values } = this;
    return (
      !built ||
      this.numbers.some(({ live }, i) => !live && values[i] !== built.values[i])
    );
  }

  // One thing after the other, always with the newest values.
  private async work() {
    if (this.working) return;
    this.working = true;
    try {
      while (this.changed && !this.closed) {
        this.changed = false;
        if (this.needsBuild() && !(await this.rebuild())) continue;
        if (this.closed) return;
        this.host.tell("running");
        await this.run();
      }
    } catch (error) {
      if (!this.closed) this.fail(err(error));
    } finally {
      this.working = false;
      if (!this.closed) this.host.tell("done");
    }
  }

  private fail(problem: string) {
    this.host.show({ text: "", problem, series: [], charts: [], pictures: [] });
  }

  private async rebuild() {
    this.host.tell("building");
    const values = this.values;
    for (;;) {
      const { bytes, problems } = await this.host.build(
        askingSource(
          this.source,
          this.numbers,
          values,
          this.fileName,
          this.language,
        ),
      );
      if (this.closed) return false;
      if (bytes) {
        this.built = { bytes, values };
        return true;
      }
      const errors = problems.filter(({ severity }) => severity === "error");
      // A number that has to be known in advance can't be asked for.
      const fewer = withoutCalls(
        this.source,
        this.numbers,
        errors.filter((p) => p.file === this.fileName).map((p) => p.line),
      );
      if (fewer) {
        this.numbers = fewer;
        continue;
      }
      this.built = undefined;
      this.fail(
        errors.length
          ? errors
              .slice(0, 5)
              .map((p) => `${p.file}:${p.line}: ${translateMessage(p.message)}`)
              .join("\n")
          : t("Build failed. See terminal."),
      );
      return false;
    }
  }

  private run() {
    return new Promise<void>((resolve) => {
      const shown: Shown = { text: "", series: [], charts: [], pictures: [] };
      const show = () => this.host.show({ ...shown });
      const started = performance.now();
      let hasWindow = false;
      const end = (problem?: string) => {
        stop();
        clearInterval(progress);
        clearTimeout(limit);
        this.interrupt = undefined;
        if (problem !== undefined) shown.problem = problem;
        if (!this.closed) show();
        resolve();
      };
      const stop = this.host.start(this.built!.bytes, this.values, {
        hear: (event) => {
          switch (event.type) {
            case "output":
              shown.text = (shown.text + event.text).slice(-mostText);
              break;
            case "series":
              shown.series = event.series;
              break;
            case "charts":
              shown.charts = event.charts;
              break;
            case "picture":
              shown.pictures = [...shown.pictures, event.picture];
              break;
            case "exit":
              end(
                event.code
                  ? t("Exited with code {code}", { code: event.code })
                  : undefined,
              );
              break;
            case "failed":
              end(translateMessage(event.message));
          }
        },
        answer: async (question) => {
          if (question.type === "input") return { input: null };
          if (!hasWindow) {
            hasWindow = true;
            clearTimeout(limit);
          }
          shown.frame = question;
          show();
          await new Promise(requestAnimationFrame);
          return { controls: this.host.controls(), knobs: this.values };
        },
      });
      const progress = setInterval(() => {
        if (!hasWindow && performance.now() - started > patience) show();
      }, patience);
      const limit = setTimeout(
        () =>
          end(t("Time limit reached ({limit}s)", { limit: longest / 1000 })),
        longest,
      );
      this.interrupt = () => {
        if (this.closed) return end();
        // It hears of the new value with its next picture.
        if (hasWindow && !this.needsBuild()) {
          this.changed = false;
          return;
        }
        // Short programs may finish, so that every step shows something.
        const left = patience - (performance.now() - started);
        if (hasWindow || left <= 0) end();
        else setTimeout(() => this.changed && this.interrupt?.(), left + 1);
      };
    });
  }
}
