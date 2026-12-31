import type { Chart } from "../charts.ts";
import type { Series } from "../model.ts";
import type { Picture, Sound } from "../media.ts";
import type { Workspace } from "../model.ts";
import type { Controls, Frame } from "../runtime/protocol.ts";
import { jobFor, prepareAlone, runAlone } from "../runtime/runAlone.ts";
import type { Runner } from "../runtime/useRunner.ts";
import { Shell } from "./shell.ts";

// The shell of one workspace with everything on its screen. It goes on when its
// window was closed and is opened again.

export type Entry =
  | { kind: "command"; text: string }
  | { kind: "text"; text: string; mistake: boolean }
  | {
      kind: "shown";
      series: Series[];
      charts: Chart[];
      pictures: Picture[];
      sounds: Sound[];
    };
export type ShellSession = {
  // The window sets these, each time that it opens.
  workspace: Workspace;
  build: Runner["buildAlone"];
  changed: () => void;
  showFrame: (frame?: Frame) => void;

  /** The lines that were entered, for the arrow keys. */
  past: string[];
  controls: { current: Controls };
  /** There while something waits for a line. */
  answer?: (line: string | null) => void;
  readonly entries: Entry[];
  command: (text: string) => void;
  print: (text: string, mistake?: boolean) => void;
  clear: () => void;
  reply: (line: string | null) => void;
  /** After a command, whatever it left open. */
  settle: () => void;
  shell: Shell;
};

const mostText = 200_000;
const mostEntries = 600;

export function createSession() {
  let entries: Entry[] = [];
  const add = (entry: Entry) => {
    entries.push(entry);
    if (entries.length > mostEntries) entries.shift();
    session.changed();
  };
  const session: ShellSession = {
    workspace: undefined as unknown as Workspace,
    build: undefined as unknown as Runner["buildAlone"],
    changed: () => {},
    showFrame: () => {},
    past: [],
    controls: { current: { x: 0, y: 0, keys: [], buttons: 0 } },
    get entries() {
      return entries;
    },
    command: (text: string) => add({ kind: "command", text: text + "\n" }),
    print(text: string, mistake = false) {
      const last = entries.at(-1);
      if (last?.kind !== "text" || last.mistake !== mistake)
        return add({ kind: "text", text: text.slice(-mostText), mistake });
      last.text = (last.text + text).slice(-mostText);
      session.changed();
    },
    clear() {
      entries = [];
      session.changed();
    },
    reply(line: string | null) {
      const { answer } = session;
      session.answer = undefined;
      answer?.(line);
      session.changed();
    },
    settle() {
      session.answer = undefined;
      session.controls.current = { x: 0, y: 0, keys: [], buttons: 0 };
      session.showFrame();
      session.changed();
    },
    shell: new Shell({
      workspace: () => session.workspace,
      print: (text, mistake) => session.print(text, mistake),
      show(event) {
        // The lines of a program come again and again, each time with more.
        const last = entries.at(-1);
        const shown =
          last?.kind === "shown"
            ? last
            : {
                kind: "shown" as const,
                series: [],
                charts: [],
                pictures: [],
                sounds: [],
              };
        const next: Entry =
          event.type === "series"
            ? { ...shown, series: event.series }
            : event.type === "charts"
              ? { ...shown, charts: event.charts }
              : event.type === "picture"
                ? { ...shown, pictures: [...shown.pictures, event.picture] }
                : { ...shown, sounds: [...shown.sounds, event.sound] };
        if (last === shown) entries.pop();
        add(next);
      },
      ask: () =>
        new Promise((resolve) => {
          session.answer = resolve;
          session.changed();
        }),
      build: (file) => session.build(file),
      start(workspace, file, bytes, args, input, host) {
        const stop = runAlone(
          { ...jobFor(workspace, file, bytes, args), input },
          host,
        );
        prepareAlone();
        return stop;
      },
      async draw(question) {
        if (question.type !== "frame") return { input: null };
        session.showFrame(question);
        await new Promise(requestAnimationFrame);
        const controls = { ...session.controls.current };
        session.controls.current.typed = "";
        session.controls.current.wheel = 0;
        return { controls };
      },
      clear: () => session.clear(),
    }),
  };
  return session;
}
