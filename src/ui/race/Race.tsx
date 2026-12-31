import {
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Flag, Plus, X } from "lucide-react";
import { formatNumber, t } from "../../i18n/translate";
import { createGrid, type Grid } from "../../loading/grid";
import { clamp } from "../../loading/math";
import { createPainter } from "../../loading/painter";
import { argv, type Doc, type Settings, type Workspace } from "../../model";
import { basename } from "../../paths";
import { animals } from "../../race/animals";
import { drawRace, laneAt, type RaceView } from "../../race/draw";
import { measure } from "../../race/measure";
import {
  levels,
  mostRunners,
  placesOf,
  runningTimes,
  sameOutput,
  shortest,
  type Level,
  type Result,
} from "../../race/race";
import { prepareAlone } from "../../runtime/runAlone";
import type { Runner } from "../../runtime/useRunner";
import { isRunnable } from "../../workspace";
import { IconButton, Modal } from "../common";
import { motionTime, reducedMotion } from "../motion";
import { interfaceScale } from "../scale";
import { ThemePalette } from "../useTheme";
import "./race.css";

const cellWidth = 7;
const proportion = 1.9;
const frameTime = 1000 / 40;
/** Seconds from "3" to the start. */
const countdown = 1.8;

type Entry = { key: number; file: string; level: Level };
type Phase = RaceView["phase"];

const rounded = (value: number, digits: number) =>
  Number(value.toFixed(digits));
const timeText = (time: number) =>
  time >= 1000
    ? formatNumber(rounded(time / 1000, 2)) + " s"
    : formatNumber(rounded(time, time < 10 ? 2 : 1)) + " ms";

/** Programs, or one with different optimization, run against each other. */
export default function Race({
  file,
  workspace,
  settings,
  args,
  build,
  close,
}: {
  file: Doc;
  workspace: Workspace;
  settings: Settings;
  args: string;
  build: Runner["buildAlone"];
  close: () => void;
}) {
  const { bg, fg, accent } = useContext(ThemePalette);
  const programs = workspace.files.filter((f) => isRunnable(f) && !f.cells);
  const [entries, setEntries] = useState<Entry[]>(() =>
    (["0", "2", "s"] as const).map((level, key) => ({
      key,
      file: file.id,
      level,
    })),
  );
  const [phase, setPhase] = useState<Phase>("waiting");
  const [results, setResults] = useState<Result[]>([]);
  const [problem, setProblem] = useState("");
  const area = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const glow = useRef<HTMLCanvasElement>(null);
  const bar = useRef<HTMLProgressElement>(null);
  const work = useRef<ReturnType<typeof measure>>(undefined);
  const scene = useRef({
    time: 0,
    since: 0,
    rows: 0,
    cheers: new Map<number, number>(),
  });
  const latest = useRef({ entries, phase, results });
  latest.current = { entries, phase, results };

  const nameOf = (id: string) =>
    basename(programs.find((f) => f.id === id)?.name ?? "");
  const animalOf = ({ key }: Entry) => key % animals.length;
  const names = useRef(nameOf);
  names.current = nameOf;

  function enter(next: Phase) {
    scene.current.since = 0;
    latest.current.phase = next;
    setPhase(next);
  }

  useEffect(() => {
    prepareAlone();
    return () => {
      work.current?.stop();
      prepareAlone(false);
    };
  }, []);

  useLayoutEffect(() => {
    const node = area.current!;
    let grid: Grid | undefined;
    let show: (grid: Grid) => void;
    let request = 0;
    let last = 0;
    const still = () => !motionTime(1) || reducedMotion.matches;
    function paint() {
      if (!grid) return;
      const { entries, phase, results } = latest.current;
      const { time, since, cheers } = scene.current;
      const needed = results.length ? runningTimes(results) : [];
      const places = placesOf(results);
      const shown = phase === "running" || phase === "over";
      drawRace(grid, {
        time: still() ? 0.3 : time,
        since: still() && phase === "over" ? 99 : since,
        phase,
        lanes: entries.map((entry, i) => {
          const seconds = needed[i];
          const result = shown ? results[i] : undefined;
          return {
            animal: animalOf(entry),
            label: `${names.current(entry.file)} -O${entry.level}`,
            progress:
              !shown || !seconds
                ? 0
                : phase === "over"
                  ? 1
                  : clamp(since / seconds),
            time:
              result?.time === undefined
                ? result && "?"
                : timeText(result.time),
            place: places[i],
            out: !!result && result.time === undefined,
            cheered: cheers.get(entry.key),
          };
        }),
      });
      show(grid);
    }
    function move(now: number) {
      request = requestAnimationFrame(move);
      if (now - last < frameTime - 2) return;
      const passed = clamp((now - last) / 1000, 0, 0.1);
      last = now;
      const current = scene.current;
      current.time += passed;
      current.since += passed;
      const { phase, results } = latest.current;
      if (phase === "ready" && (current.since > countdown || still()))
        enter("running");
      else if (phase === "running") {
        const needed = runningTimes(results).filter(
          (time) => time !== undefined,
        );
        if (still() || current.since > Math.max(0, ...needed) + 0.2)
          enter("over");
      }
      paint();
    }
    function resize() {
      const scale = Math.min(devicePixelRatio || 1, 2);
      const wide = cellWidth * interfaceScale(node);
      // Whole pixels keep the characters sharp.
      const size = {
        width: Math.max(1, Math.round(wide * scale)) / scale,
        height: Math.max(1, Math.round(wide * proportion * scale)) / scale,
      };
      const columns = Math.floor(node.clientWidth / size.width);
      const rows = Math.floor(node.clientHeight / size.height);
      if (columns < 1 || rows < 1) return;
      scene.current.rows = rows;
      grid = createGrid(columns, rows, size.height / size.width);
      show = createPainter(
        canvas.current!,
        glow.current!,
        grid,
        { bg, fg, accent, motion: 1 },
        scale,
        size,
      );
      paint();
    }
    const observer = new ResizeObserver(resize);
    observer.observe(node);
    request = requestAnimationFrame(move);
    return () => {
      cancelAnimationFrame(request);
      observer.disconnect();
    };
  }, [bg, fg, accent]);

  const busy =
    phase === "measuring" || phase === "ready" || phase === "running";
  function change(next: Entry[]) {
    setEntries(next);
    setResults([]);
    setProblem("");
    enter("waiting");
  }
  async function start() {
    setProblem("");
    setResults([]);
    enter("measuring");
    work.current = measure(
      entries.map(({ file, level }) => ({
        file: programs.find((f) => f.id === file)!,
        level,
      })),
      {
        workspace,
        settings,
        args: argv(args),
        build,
        tell: (done) => {
          if (bar.current) bar.current.value = done;
        },
      },
    );
    try {
      const found = await work.current.result;
      if (!found) return;
      latest.current.results = found;
      setResults(found);
      enter("ready");
    } catch (error) {
      setProblem(error instanceof Error ? error.message : String(error));
      enter("waiting");
    }
  }
  function add() {
    // Another program is more interesting than the same one again.
    const used = new Set(entries.map(({ file }) => file));
    const other = programs.find(({ id }) => !used.has(id));
    const free = levels.find(
      (level) => !entries.some((e) => e.file === file.id && e.level === level),
    );
    change([
      ...entries,
      {
        // Keeps the animals of the others, and takes one that nobody has.
        key: [0, 1, 2, 3, 4].find(
          (key) => !entries.some((entry) => entry.key === key),
        )!,
        file: other?.id ?? file.id,
        level: other ? "2" : (free ?? "0"),
      },
    ]);
  }
  function cheer(event: React.MouseEvent) {
    const box = area.current!.getBoundingClientRect();
    const row = ((event.clientY - box.top) / box.height) * scene.current.rows;
    const index = entries.findIndex((_, i) => {
      const { top, height } = laneAt(scene.current.rows, entries.length, i);
      return row >= top && row < top + height;
    });
    if (index >= 0)
      scene.current.cheers.set(entries[index].key, scene.current.time);
  }

  const places = placesOf(results);
  const over = phase === "over";
  const times = results.flatMap(({ time }) =>
    time === undefined ? [] : [time],
  );
  const slowest = Math.max(...times);
  return (
    <Modal wide title={t("Race")} close={close}>
      <div className="race">
        <div className="race-track" ref={area} dir="ltr" onClick={cheer}>
          <canvas ref={canvas} aria-hidden="true" />
          <canvas ref={glow} aria-hidden="true" />
        </div>
        <div className="race-list">
          {entries.map((entry, i) => {
            const result = over ? results[i] : undefined;
            const set = (part: Partial<Entry>) =>
              change(entries.map((e) => (e === entry ? { ...e, ...part } : e)));
            return (
              <div key={entry.key} className="race-row">
                <select
                  aria-label={t("Program")}
                  disabled={busy}
                  value={entry.file}
                  onChange={(event) => set({ file: event.target.value })}
                >
                  {programs.map(({ id, name }) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
                <select
                  aria-label={t("Optimization")}
                  disabled={busy}
                  value={entry.level}
                  onChange={(event) =>
                    set({ level: event.target.value as Level })
                  }
                >
                  {levels.map((level) => (
                    <option key={level} value={level}>
                      {"-O" + level}
                    </option>
                  ))}
                </select>
                <span
                  className={places[i] === 1 && over ? "first" : ""}
                  data-testid="time"
                >
                  {result?.time !== undefined && (
                    <>
                      <b>{timeText(result.time)}</b>
                      {result.time < slowest * 0.97 && result.time > 0 && (
                        <small>
                          {t("{count} times as fast", {
                            count: formatNumber(
                              rounded(slowest / result.time, 1),
                            ),
                          })}
                        </small>
                      )}
                    </>
                  )}
                  {result?.problem && <em>{result.problem}</em>}
                </span>
                <IconButton
                  label={t("Remove")}
                  disabled={busy || entries.length < 2}
                  onClick={() => change(entries.filter((e) => e !== entry))}
                >
                  <X />
                </IconButton>
              </div>
            );
          })}
        </div>
        <div className="race-bar">
          <button
            disabled={busy || entries.length >= mostRunners}
            onClick={add}
          >
            <Plus />
            {t("Add a runner")}
          </button>
          <span role="status">
            {problem ? (
              <em>{problem}</em>
            ) : phase === "measuring" ? (
              <>
                {t("Measuring the programs…")}
                <progress ref={bar} max={1} />
              </>
            ) : over && times.length > 1 && slowest < shortest ? (
              t(
                "These programs are too quick to compare. Give them more to do.",
              )
            ) : over && !sameOutput(results) ? (
              t("They don't all print the same.")
            ) : over ? (
              t("The middle of several runs, in this browser.")
            ) : (
              t("Click a lane to cheer.")
            )}
          </span>
          <button
            className="primary"
            data-focus
            disabled={busy}
            onClick={() => void start()}
          >
            <Flag />
            {over ? t("Race again") : t("Start the race")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
