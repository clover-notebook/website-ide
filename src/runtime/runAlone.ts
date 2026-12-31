import { fileBytes } from "../contents.ts";
import { allFolders, type Doc, type Workspace } from "../model.ts";
import { programPath } from "../workspace.ts";
import { err, type Answer, type Event, type Execute } from "./protocol.ts";

// Runs a program that another part of the app has built, apart from the one that
// the user started with Run. Nothing of it reaches the terminal or a workspace.

type Question = Extract<Event, { type: "input" | "frame" }>;
export type AloneHost = {
  hear: (event: Event) => void;
  /** Answers a program that wants a line of input or shows a picture. */
  answer?: (question: Question) => Answer | Promise<Answer>;
};

/** What a program of the workspace starts with. It sees the files as they are. */
export const jobFor = (
  workspace: Workspace,
  file: Doc,
  bytes: Uint8Array<ArrayBuffer>,
  args: string[] = [],
): Omit<Execute, "bridge"> => ({
  fileName: programPath(file),
  bytes,
  args,
  files: workspace.files
    .filter((doc) => doc.id !== file.id && !doc.cells)
    .map((doc) => ({ path: doc.name, data: fileBytes(doc) })),
  folders: allFolders(workspace),
});

const newWorker = () =>
  new Worker(new URL("./run.worker.ts", import.meta.url), { type: "module" });

// Starting a worker takes longer than most programs, so the next one is ready.
let spare: Worker | undefined;

/** Prepares the next start, or lets go of what was prepared. */
export function prepareAlone(wanted = true) {
  if (wanted) spare ??= newWorker();
  else {
    spare?.terminate();
    spare = undefined;
  }
}

/** Starts it. The result stops it, after which nothing of it is heard. */
export function runAlone(
  job: Omit<Execute, "bridge">,
  { hear, answer = () => ({ input: null }) }: AloneHost,
) {
  const worker = spare ?? newWorker();
  spare = undefined;
  let stopped = false;
  const stop = () => {
    stopped = true;
    worker.terminate();
  };
  const end = (event: Event) => {
    if (stopped) return;
    stop();
    hear(event);
  };
  const reply = async (question: Question) => {
    try {
      const value = await answer(question);
      if (stopped) return;
      // Without JSPI, the program waits for the service worker instead.
      if (question.ticket)
        navigator.serviceWorker.controller?.postMessage({
          ticket: question.ticket,
          answer: value,
        });
      else worker.postMessage(value);
    } catch (error) {
      end({ type: "failed", message: err(error) });
    }
  };
  worker.onerror = (event) =>
    end({ type: "failed", message: event.message || "Program worker failed." });
  worker.onmessage = ({ data }: MessageEvent<Event>) => {
    if (stopped) return;
    if (data.type === "input" || data.type === "frame") void reply(data);
    else if (data.type === "exit" || data.type === "failed") end(data);
    else hear(data);
  };
  const bridge = navigator.serviceWorker?.controller
    ? new URL("./__clover_input__/", document.baseURI).href
    : "";
  worker.postMessage({ ...job, bridge } satisfies Execute);
  return stop;
}
