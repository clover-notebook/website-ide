// Runs a notebook that an installed compiler has built, and reports the same
// events as the built-in compiler. README.md beside this has the rules.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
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
  // An empty folder, for the times that the program was told.
  folder: string;
  ordered: boolean;
  livesOn: boolean;
  // Whether the new code reads input. Only then it makes sense to ask for some.
  reads: boolean;
  send: (event: Event) => void;
  ask: () => Promise<string | null>;
  signal: AbortSignal;
};

const outputLimit = 512 * 1024;
const waitingLimit = 8 * 1024 * 1024;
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

export async function runProgram(run: ProgramRun): Promise<void> {
  const { send, previous, count } = run;
  const token = randomBytes(9).toString("hex");
  const charts = chartRecorder();
  let memory: ArrayBuffer = new ArrayBuffer(0);
  const media = mediaRecorder(() => memory);
  let step = -1,
    written = 0,
    failure = "",
    ended = false,
    lastSign = Date.now();
  const traces: Trace[] = [];
  const isNew = (index: number) =>
    index >= previous.length && (index < count || !run.livesOn);

  const times = join(run.folder, "times");
  const newTimes = join(run.folder, "new-times");
  const known = previous
    .flat()
    .flatMap((event) => (event.type === "clock" ? [event.bytes] : []));
  await writeFile(times, Buffer.concat(known));

  await new Promise<void>((resolve) => {
    const child = spawn(run.path, run.args, {
      cwd: run.cwd,
      env: {
        ...run.env,
        CLOVER_CELLS: token,
        CLOVER_EARLIER: String(previous.length),
        CLOVER_TIMES: times,
        CLOVER_NEW_TIMES: newTimes,
      },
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
      if (failure || !isNew(step)) return;
      text = text.replaceAll("\r\n", "\n");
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
    // Both streams have a mark for each cell. What one of them brings after a mark
    // waits until the other one got there too, or an error would show below the
    // cell that follows it.
    const streams = [false, true].map((stderr) => ({
      stderr,
      items: [] as (string | Message)[],
      ended: false,
    }));
    let waiting = 0;
    const isMark = (item?: string | Message) =>
      typeof item === "object" && item.name === "cell";
    function drain() {
      for (;;) {
        for (const { stderr, items } of streams)
          while (items.length && !isMark(items[0])) {
            const item = items.shift()!;
            if (typeof item === "string") {
              waiting -= item.length;
              show(item, stderr);
            } else receive(item);
          }
        // A program can close one of them, or send it elsewhere.
        const ready = streams.every(
          ({ items, ended }) => items.length || ended || waiting > waitingLimit,
        );
        const marks = streams.filter(({ items }) => items.length);
        if (!ready || !marks.length) return;
        const next = Math.min(
          ...marks.map(({ items }) => Number((items[0] as Message).values[0])),
        );
        for (const { items } of marks)
          if (Number((items[0] as Message).values[0]) === next) items.shift();
        enter(next);
      }
    }
    function listen(stream: (typeof streams)[number]) {
      const { stderr, items } = stream;
      const decoder = new StringDecoder("utf8");
      const reader = messageReader(
        token,
        (text) => {
          waiting += text.length;
          items.push(text);
        },
        // Errors only have marks.
        (message) => {
          if (!stderr || message.name === "cell") items.push(message);
        },
      );
      const handle = (read: () => void) => {
        if (failure) return;
        try {
          read();
          drain();
        } catch (error) {
          fail(error instanceof Error ? error.message : String(error));
        }
      };
      const source = stderr ? child.stderr : child.stdout;
      source.on("data", (chunk: Buffer) => {
        lastSign = Date.now();
        handle(() => reader.read(decoder.write(chunk)));
      });
      source.on("end", () =>
        handle(() => {
          reader.end();
          stream.ended = true;
        }),
      );
    }
    streams.forEach(listen);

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
      void finish(null, null);
    });
    child.on("close", (code, signal) => void finish(code, signal));
    async function finish(code: number | null, signal: NodeJS.Signals | null) {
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
      else {
        const bytes = await readFile(newTimes).catch(() => undefined);
        if (bytes?.length) traces.at(-1)?.push({ type: "clock", bytes });
        send({
          type: "exit",
          code: code ?? 0,
          files: [],
          // Only a program that came to its end can go on with another cell.
          traces: step === count && !run.ordered ? traces : undefined,
        });
      }
      resolve();
    }
  });
}
