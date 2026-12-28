// Runs a notebook that an installed compiler has built, and reports the same
// events as the built-in compiler. README.md beside this has the rules.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile } from "node:fs/promises";
import { StringDecoder } from "node:string_decoder";
import { chartLimits } from "../../src/charts.ts";
import { chartRecorder } from "../../src/runtime/chartRecorder.ts";
import { mediaRecorder } from "../../src/runtime/mediaRecorder.ts";
import type { Event, Trace } from "../../src/runtime/protocol.ts";
import {
  bytesValue,
  messageReader,
  textValue,
  type Message,
} from "./messages.ts";

export type ProgramRun = {
  path: string;
  args: string[];
  cwd: string;
  env: Record<string, string | undefined>;
  count: number;
  previous: Trace[];
  ordered: boolean;
  livesOn: boolean;
  // Whether the new code reads input. Only then it makes sense to ask for some.
  reads: boolean;
  send: (event: Event) => void;
  ask: () => Promise<string | null>;
  signal: AbortSignal;
};

const outputLimit = 512 * 1024;
const crashes: Record<string, string> = {
  SIGSEGV: "The program used memory that isn’t its own (segmentation fault).",
  SIGBUS: "The program used memory that isn’t its own (bus error).",
  SIGFPE: "The program divided by zero, or did another impossible calculation.",
  SIGABRT: "The program stopped itself (abort).",
  SIGILL: "The program reached code that it can’t run.",
};
// What Windows calls the same.
const windowsCrashes: Record<number, string> = {
  0xc0000005: crashes.SIGSEGV,
  0xc0000094: crashes.SIGFPE,
  0xc00000fd: "The program used up its stack, often through endless recursion.",
  0xc0000135:
    "A DLL that the program needs is missing. Is the folder of the compiler in PATH?",
};

/** Whether the program waits for a line right now. Only Linux can tell. */
async function waitsForInput(pid: number) {
  if (process.platform !== "linux") return undefined;
  try {
    const call = await readFile(`/proc/${pid}/syscall`, "utf8");
    // read is 0 on x86-64 and 63 on Arm. Its first argument is the input.
    return /^(0|63) 0x0 /.test(call);
  } catch {
    return undefined;
  }
}

export function runProgram(run: ProgramRun): Promise<void> {
  const { send, previous, count } = run;
  const token = randomBytes(9).toString("hex");
  const charts = chartRecorder();
  let memory: ArrayBuffer = new ArrayBuffer(0);
  const media = mediaRecorder(() => memory);
  let step = -1,
    errorStep = -1,
    written = 0,
    failure = "",
    ended = false,
    lastSign = Date.now();
  const traces: Trace[] = [];
  const isNew = (index: number) =>
    index >= previous.length && (index < count || !run.livesOn);

  return new Promise((resolve) => {
    const child = spawn(run.path, run.args, {
      cwd: run.cwd,
      env: { ...run.env, CLOVER_CELLS: token },
      windowsHide: true,
    });
    const stop = () => child.kill("SIGKILL");
    run.signal.addEventListener("abort", stop, { once: true });
    if (run.signal.aborted) stop();
    const fail = (message: string) => {
      failure ||= message;
      stop();
    };

    function finishCell() {
      const drawn = charts.take();
      if (drawn.series.length) send({ type: "series", series: drawn.series });
      if (drawn.charts.length) send({ type: "charts", charts: drawn.charts });
      media.nextCell();
    }
    function show(text: string, stderr: boolean) {
      if (failure || !isNew(stderr ? errorStep : step)) return;
      const room = outputLimit - written;
      written += text.length;
      if (room > 0) send({ type: "output", text: text.slice(0, room), stderr });
      if (written > outputLimit)
        fail(
          "Output stopped at 512 KiB. Check the program for an endless loop.",
        );
    }
    function enter(index: number) {
      if (isNew(step)) finishCell();
      step = index;
      if (index >= previous.length && index < count) {
        traces.push([]);
        send({ type: "cell", index });
      }
    }
    function receive({ name, values }: Message) {
      if (name === "cell") return enter(Number(values[0]));
      if (!isNew(step)) return;
      const number = (at: number) => Number(values[at]);
      const series = textValue(values[0]) || "Series";
      switch (name) {
        case "point":
          return charts.point(series, number(1), number(2));
        case "chart": {
          const [title, x, y] = values.map((v) => textValue(v) || undefined);
          return charts.start({ title, x, y });
        }
        case "bar":
          return charts.bar(series, textValue(values[1]) ?? "", number(2));
        case "sample":
          return charts.sample(series, number(1));
        case "bins":
          return charts.bins(number(0));
        case "heatmap": {
          const [rows, columns] = [number(1), number(2)];
          if (rows < 1 || columns < 1 || rows * columns > chartLimits.cells)
            throw Error(
              "plot_heatmap needs at least one row and column, and up to 65,536 values.",
            );
          const all = new Float64Array(bytesValue(values[3]), 8);
          if (all.length < rows * columns)
            throw Error("plot_heatmap needs a pointer to its double values.");
          return charts.heatmap(
            textValue(values[0]) || "Heatmap",
            [...all],
            columns,
          );
        }
        case "picture":
          memory = bytesValue(values[4]);
          return send({
            type: "picture",
            picture: media.picture(
              textValue(values[0]) ?? "",
              8,
              number(1),
              number(2),
              number(3),
            ),
          });
        case "sound":
          memory = bytesValue(values[4]);
          return send({
            type: "sound",
            sound: media.sound(
              textValue(values[0]) ?? "",
              8,
              number(1),
              number(2),
              number(3),
            ),
          });
      }
    }
    function listen(stderr: boolean) {
      const decoder = new StringDecoder("utf8");
      const reader = messageReader(
        token,
        (text) => show(text.replaceAll("\r\n", "\n"), stderr),
        (message) => {
          if (!stderr) return receive(message);
          errorStep = Number(message.values[0]);
        },
      );
      const stream = stderr ? child.stderr : child.stdout;
      stream.on("data", (chunk: Buffer) => {
        lastSign = Date.now();
        if (failure) return;
        try {
          reader.read(decoder.write(chunk));
        } catch (error) {
          fail(error instanceof Error ? error.message : String(error));
        }
      });
      stream.on("end", () => {
        if (!failure) reader.end();
      });
    }
    listen(false);
    listen(true);

    // Lines that it got earlier come first, so that it reads the same again.
    // A program can end without reading them.
    child.stdin.on("error", () => {});
    let open = true;
    const write = (line: string | null) => {
      if (!open) return;
      if (line === null) {
        open = false;
        child.stdin.end();
      } else child.stdin.write(line + "\n");
    };
    for (const trace of previous)
      for (const event of trace) if (event.type === "input") write(event.input);

    let asking = false;
    const watch = setInterval(async () => {
      if (asking || !open || ended || !run.reads || !isNew(step)) return;
      asking = true;
      try {
        const waits = child.pid ? await waitsForInput(child.pid) : undefined;
        // Elsewhere, silence for a moment is the only sign.
        if (waits === false || Date.now() - lastSign < (waits ? 40 : 400))
          return;
        const line = await run.ask();
        if (ended || run.signal.aborted) return;
        traces.at(-1)?.push({ type: "input", input: line });
        lastSign = Date.now();
        write(line);
      } finally {
        asking = false;
      }
    }, 60);
    // Without this, a program that reads although nothing suggests it would wait
    // forever.
    if (!run.reads) write(null);

    child.on("error", (error) => {
      failure ||= `The program could not start: ${error.message}`;
      finish(null, null);
    });
    child.on("close", finish);
    function finish(code: number | null, signal: NodeJS.Signals | null) {
      if (ended) return;
      ended = true;
      clearInterval(watch);
      run.signal.removeEventListener("abort", stop);
      if (run.signal.aborted) return resolve();
      if (isNew(step) && !failure) finishCell();
      const crash =
        (signal &&
          (crashes[signal] ?? `The program was ended by ${signal}.`)) ||
        windowsCrashes[(code ?? 0) >>> 0];
      if (failure || crash)
        send({ type: "failed", message: failure || crash || "" });
      else
        send({
          type: "exit",
          code: code ?? 0,
          files: [],
          // Only a program that came to its end can go on with another cell.
          traces: step === count && !run.ordered ? traces : undefined,
        });
      resolve();
    }
  });
}
