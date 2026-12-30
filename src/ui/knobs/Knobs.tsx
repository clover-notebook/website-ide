import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from "react";
import { Check, LoaderCircle, RotateCcw } from "lucide-react";
import { highlightCode } from "@lezer/highlight";
import { parseC } from "../../editor/cSyntax";
import { parseCpp } from "../../editor/cppSyntax";
import { colorNames } from "../../editor/codeColors";
import { t } from "../../i18n/translate";
import {
  findNumbers,
  stepOf,
  turned,
  withValues,
  write,
  type Turnable,
} from "../../knobs/numbers";
import { Player, type PlayerState, type Shown } from "../../knobs/player";
import { languageOf } from "../../language";
import { argv, type Doc, type Workspace } from "../../model";
import { basename } from "../../paths";
import type { Controls } from "../../runtime/protocol";
import { jobFor, prepareAlone, runAlone } from "../../runtime/runAlone";
import type { Runner } from "../../runtime/useRunner";
import { programPath } from "../../workspace";
import { FileIcon, Modal } from "../common";
import { Pictures } from "../Media";
import { Plots } from "../Plot";
import { interfaceScale } from "../scale";
import { Graphics } from "../Terminal";
import "./knobs.css";

type Part = { text: string; color: string; number?: number };

/** The colored code by line, with each number that can be turned on its own. */
function partsOf(source: string, numbers: Turnable[], cpp: boolean) {
  const lines: Part[][] = [[]];
  let at = 0;
  let next = 0;
  const add = (text: string, color: string) => {
    while (text) {
      const number = numbers[next];
      const inside = number && at >= number.from;
      const end = !number ? Infinity : inside ? number.to : number.from;
      const piece = text.slice(0, end - at);
      lines
        .at(-1)!
        .push({ text: piece, color, number: inside ? next : undefined });
      at += piece.length;
      text = text.slice(piece.length);
      if (number && at >= number.to) next++;
    }
  };
  highlightCode(
    source,
    cpp ? parseCpp(source) : parseC(source),
    colorNames,
    (text, names) => add(text, names.split(" ").at(-1)!),
    () => {
      at++;
      lines.push([]);
    },
  );
  return lines;
}

function Knob({
  number,
  value,
  turn,
}: {
  number: Turnable;
  value: number;
  turn: (value: number) => void;
}) {
  const start = useRef<{ x: number; value: number } | undefined>(undefined);
  const text = write(number, value);
  function move(event: PointerEvent<HTMLElement>) {
    if (!start.current) return;
    // A whole number of a few steps needs more room for each of them.
    const pixels =
      Number.isInteger(stepOf(number)) && number.value < 30 ? 9 : 4;
    const way = event.clientX - start.current.x;
    const steps = Math.round(
      way / pixels / interfaceScale(event.currentTarget),
    );
    turn(turned(number, start.current.value, steps));
  }
  function press(event: KeyboardEvent) {
    const steps = {
      ArrowUp: 1,
      ArrowRight: 1,
      ArrowDown: -1,
      ArrowLeft: -1,
      PageUp: 10,
      PageDown: -10,
    }[event.key];
    if (event.key === "Home") turn(number.value);
    else if (steps) turn(turned(number, value, steps));
    else return;
    event.preventDefault();
  }
  return (
    <span
      className={"knob " + (value === number.value ? "" : "turned")}
      role="slider"
      tabIndex={0}
      aria-label={t("Number in line {line}", { line: number.line })}
      aria-valuenow={value}
      aria-valuetext={text}
      title={t("Drag to change. Double-click to go back to {number}.", {
        number: number.digits + number.ending,
      })}
      onPointerDown={(event) => {
        if (event.button) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        start.current = { x: event.clientX, value };
      }}
      onPointerMove={move}
      onPointerUp={() => (start.current = undefined)}
      onPointerCancel={() => (start.current = undefined)}
      onDoubleClick={() => turn(number.value)}
      onKeyDown={press}
    >
      {text}
    </span>
  );
}

const nothing: Shown = { text: "", series: [], charts: [], pictures: [] };

/** The code of a program beside what it does, while its numbers are turned. */
export default function Knobs({
  file,
  workspace,
  args,
  build,
  keep,
  close,
}: {
  file: Doc;
  workspace: Workspace;
  args: string;
  build: Runner["buildAlone"];
  keep: (source: string) => void;
  close: () => void;
}) {
  const language = languageOf(file, workspace.files);
  const numbers = useMemo(() => findNumbers(file.source, language), []);
  const lines = useMemo(
    () => partsOf(file.source, numbers, language === "c++"),
    [numbers],
  );
  const original = useMemo(() => numbers.map(({ value }) => value), [numbers]);
  const [values, setValues] = useState(original);
  const [shown, show] = useState<Shown>(nothing);
  const [state, tell] = useState<PlayerState>("building");
  const controls = useRef<Controls>({ x: 0, y: 0, keys: [], buttons: 0 });
  const player = useRef<Player>(undefined);

  useEffect(() => {
    const words = argv(args);
    prepareAlone();
    const created = new Player(
      { source: file.source, numbers, fileName: programPath(file), language },
      {
        build: (code) => build(file, { code }),
        start(bytes, knobs, host) {
          const stop = runAlone(
            { ...jobFor(workspace, file, bytes, words), knobs },
            host,
          );
          prepareAlone();
          return stop;
        },
        controls() {
          const now = { ...controls.current };
          controls.current.typed = "";
          controls.current.wheel = 0;
          return now;
        },
        show,
        tell,
      },
    );
    player.current = created;
    created.turn(original);
    return () => {
      created.close();
      prepareAlone(false);
    };
  }, []);

  // A key that is held down can come before React has drawn.
  const latest = useRef(values);
  function set(next: number[]) {
    latest.current = next;
    setValues(next);
    player.current?.turn(next);
  }
  const turn = (index: number, value: number) => {
    if (latest.current[index] === value) return;
    set(latest.current.map((old, i) => (i === index ? value : old)));
  };
  const changed = values.some((value, i) => value !== original[i]);
  const empty =
    !shown.text &&
    !shown.problem &&
    !shown.frame &&
    !shown.series.length &&
    !shown.charts.length &&
    !shown.pictures.length;

  return (
    <Modal
      wide
      title={t("Play with numbers")}
      close={close}
      tools={
        <span className="knobs-file">
          <FileIcon name={file.name} />
          {basename(file.name)}
        </span>
      }
    >
      <div className="knobs">
        <div className="knobs-code" dir="ltr">
          {lines.map((parts, i) => (
            <div className="knobs-line" key={i}>
              <i>{i + 1}</i>
              <code>
                {parts.map(({ text, color, number }, j) =>
                  number === undefined ? (
                    <span
                      key={j}
                      style={color ? { color: `var(--${color})` } : undefined}
                    >
                      {text}
                    </span>
                  ) : (
                    <Knob
                      key={j}
                      number={numbers[number]}
                      value={values[number]}
                      turn={(value) => turn(number, value)}
                    />
                  ),
                )}
              </code>
            </div>
          ))}
        </div>
        <div className="knobs-result" aria-busy={state !== "done"}>
          {shown.frame && <Graphics r={{ frame: shown.frame, controls }} />}
          <Plots series={shown.series} charts={shown.charts} />
          <Pictures pictures={shown.pictures} />
          {shown.text && <pre dir="ltr">{shown.text}</pre>}
          {shown.problem && (
            <pre className="knobs-problem" role="alert">
              {shown.problem}
            </pre>
          )}
          {empty && (
            <p>
              {state === "done"
                ? t("The program shows nothing.")
                : t("Preparing your program…")}
            </p>
          )}
        </div>
        <div className="knobs-bar">
          <span>
            {state === "building" && <LoaderCircle className="spin" />}
            {numbers.length
              ? t("Drag any number in the code and watch what happens.")
              : t("This program has no numbers to play with.")}
          </span>
          <button disabled={!changed} onClick={() => set(original)}>
            <RotateCcw />
            {t("Reset")}
          </button>
          <button
            className="primary"
            disabled={!changed}
            onClick={() => keep(withValues(file.source, numbers, values))}
          >
            <Check />
            {t("Keep these numbers")}
          </button>
        </div>
      </div>
    </Modal>
  );
}
