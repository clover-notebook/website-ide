import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChartSpline, X } from "lucide-react";
import { t } from "../../i18n/translate";
import { isHeader, languageOf } from "../../language";
import { newDoc, type Doc, type Settings, type Workspace } from "../../model";
import { basename } from "../../paths";
import { jobFor } from "../../runtime/runAlone";
import type { Runner } from "../../runtime/useRunner";
import type { Point } from "../../tryout/graph";
import { canChange, harness, ownName } from "../../tryout/harness";
import {
  automaticRange,
  tidy,
  valuesIn,
  zoomRange,
  type Range,
} from "../../tryout/ranges";
import {
  functionNamed,
  linesOf,
  type Line,
  type TryFunction as Fn,
} from "../../tryout/read";
import {
  askForMany,
  Latest,
  Session,
  type Outcome,
} from "../../tryout/session";
import { numberIn, type NumberShape } from "../../tryout/shapes";
import {
  beginning,
  numberOf,
  partAt,
  partsOf,
  readGiven,
  realText,
  valueText,
  type Answer,
  type Given,
} from "../../tryout/values";
import { IconButton } from "../common";
import { Graph } from "./Graph";
import "./tryout.css";

const answerTime = 3000;
const curveTime = 700;
/** After the last letter in the code. */
const pause = 350;
const mostPrintedLines = 4;

/** A range that the person set stays as it is. */
type OwnRange = Range & { own?: boolean };
type Program = {
  fn: Fn;
  lines: Line[];
  answer: Latest<Given[]>;
  curve: Latest<{ given: Given[]; axis: number; values: number[] }>;
  end: () => void;
};
type Curve = {
  axis: string;
  values: number[];
  answers: (Answer | undefined)[];
};
type NumberLine = Line & { shape: NumberShape };
const isNumber = (line: Line): line is NumberLine =>
  line.shape.kind === "number";

/** Calls one function with values that the person changes, and draws its answers. */
export default function TryFunction({
  name,
  parameters,
  file,
  workspace,
  settings,
  busy,
  build,
  close,
}: {
  name: string;
  parameters: string[];
  file: Doc;
  workspace: Workspace;
  settings: Settings;
  /** Something else is being built. */
  busy: boolean;
  build: Runner["buildAlone"];
  close: () => void;
}) {
  // The code as it was after the last pause in typing.
  const files = useSettled(workspace.files, pause);
  const settled = files.find((doc) => doc.id === file.id);
  const reading = useMemo(
    () =>
      settled
        ? functionNamed(settled, files, name, parameters)
        : { problem: t("This function has another name now, or it is gone.") },
    [settled, files],
  );
  const last = useRef<Fn>(undefined);
  if ("fn" in reading) last.current = reading.fn;
  const fn = last.current;
  const lines = useMemo(() => (fn ? linesOf(fn.parameters) : []), [fn]);

  const [texts, setTexts] = useState<Record<string, string>>({});
  const [ranges, setRanges] = useState<Record<string, OwnRange>>({});
  const [chosen, setChosen] = useState("");
  const [part, setPart] = useState<string>();
  const [program, setProgram] = useState<Program>();
  const [problem, setProblem] = useState("");
  const [building, setBuilding] = useState(true);
  const [outcome, setOutcome] = useState<Outcome>();
  const [curve, setCurve] = useState<Curve>();
  const [before, setBefore] = useState<Curve>();
  const latestCurve = useRef<Curve>(undefined);
  latestCurve.current = curve;

  const textFor = (list: Line[], index: number) =>
    texts[list[index].path] ?? beginning(list, index);
  const givenFor = (list: Line[]) =>
    list.map((line, i) => readGiven(line.shape, textFor(list, i)));

  const cpp = !!settled && languageOf(settled) === "c++";
  // Without the files that aren't code, so that notes can change meanwhile.
  const code = files.filter((doc) => !doc.cells).map(({ source }) => source);
  const codeKey = useRef<string[]>([]);
  if (
    code.length !== codeKey.current.length ||
    code.some((source, i) => source !== codeKey.current[i])
  )
    codeKey.current = code;
  const kept = codeKey.current;
  const built = useRef<unknown[]>([]);

  useEffect(() => {
    if (!settled || !("fn" in reading)) {
      setBuilding(false);
      setProblem("problem" in reading ? reading.problem : "");
      return;
    }
    // A run that ended in the meantime changes nothing here.
    const version = [reading, kept, settings.standard, settings.cppStandard];
    if (busy || version.every((one, i) => one === built.current[i])) return;
    const { fn } = reading;
    let outdated = false;
    setBuilding(true);
    void (async () => {
      const header = isHeader(settled.name);
      const own = `${ownName}.${cpp ? "cpp" : "c"}`;
      // A header is only included, so that it is built as everywhere else.
      const unit = header
        ? {
            ...newDoc(own),
            name: settled.name.slice(0, -basename(settled.name).length) + own,
          }
        : settled;
      const source = header
        ? `#include "${basename(settled.name)}"`
        : settled.source;
      try {
        const result = await build(unit, {
          code: harness(source, fn, cpp),
          // Only what the function needs. Another file can have a main of its own.
          settings: { ...settings, project: false },
        });
        if (outdated) return;
        built.current = version;
        if (!result.bytes) {
          const first = result.problems.find((one) => one.severity === "error");
          setProblem(
            first && basename(first.file) !== ownName && first.line
              ? t("Line {line}: {problem}", {
                  line: first.line,
                  problem: first.message,
                })
              : (first?.message ?? result.text),
          );
          return;
        }
        const job = jobFor({ ...workspace, files }, unit, result.bytes);
        setProblem("");
        setBefore(latestCurve.current);
        setProgram(startProgram(fn, job));
      } catch (error) {
        if (!outdated)
          setProblem(error instanceof Error ? error.message : String(error));
      } finally {
        if (!outdated) setBuilding(false);
      }
    })();
    return () => {
      outdated = true;
    };
  }, [reading, kept, busy, settings.standard, settings.cppStandard]);

  function startProgram(fn: Fn, job: ReturnType<typeof jobFor>): Program {
    // Two programs, so that the graph doesn't change what the function keeps
    // between two answers.
    const [one, many] = [new Session(job), new Session(job)];
    const lines = linesOf(fn.parameters);
    return {
      fn,
      lines,
      answer: new Latest(async (given) => {
        setOutcome(await one.ask([given], answerTime));
      }),
      curve: new Latest(async ({ given, axis, values }, isOutdated) => {
        const answers = await askForMany(
          many,
          (value) =>
            given.map((other, i) =>
              i === axis
                ? { kind: "number", text: String(value), value }
                : other,
            ),
          values,
          curveTime,
          isOutdated,
        );
        if (answers) setCurve({ axis: lines[axis].path, values, answers });
      }),
      end: () => {
        one.end();
        many.end();
      },
    };
  }
  useEffect(() => () => program?.end(), [program]);

  // The parameter below the graph: the chosen one, or the first number.
  const programLines = program?.lines ?? lines;
  const axisLine =
    programLines.filter(isNumber).find(({ path }) => path === chosen) ??
    programLines.find(isNumber);
  const rangeOf = (line: NumberLine): OwnRange => {
    const known = ranges[line.path];
    if (known && !line.shape.truth && !line.shape.choices) return known;
    const from = lines.findIndex(({ path }) => path === line.path);
    const start = from < 0 ? 5 : numberIn(beginning(lines, from))!;
    return automatic(line, start);
  };
  const automatic = ({ path, shape }: NumberLine, value: number) =>
    automaticRange(
      value,
      shape,
      fn?.comparisons.filter((one) => one.path === path) ?? [],
    );
  const range = axisLine && rangeOf(axisLine);
  const { values, larger } = useMemo(
    () =>
      axisLine && range
        ? valuesIn(range, axisLine.shape)
        : { values: [], larger: undefined },
    [axisLine, range?.from, range?.to, range?.step],
  );

  const given = givenFor(programLines);
  const complete = given.every((one) => one !== undefined);
  const callKey = JSON.stringify(given);
  useEffect(() => {
    if (program && complete) void program.answer.ask(given as Given[]);
  }, [program, callKey]);
  const others = JSON.stringify(
    given.map((one, i) => (programLines[i] === axisLine ? "" : one)),
  );
  const asked = useRef<Program>(undefined);
  useEffect(() => {
    if (!program || !complete || !axisLine || !program.fn.answer) return;
    // The old answers belong to other values now.
    if (asked.current === program) setBefore(undefined);
    asked.current = program;
    void program.curve.ask({
      given: given as Given[],
      axis: program.lines.indexOf(axisLine),
      values,
    });
  }, [program, others, values, complete]);

  function write(line: Line, text: string, typed = true) {
    setTexts((old) => ({ ...old, [line.path]: text }));
    if (!typed || !isNumber(line)) return;
    const read = readGiven(line.shape, text);
    const { from, to, own } = rangeOf(line);
    if (
      read?.kind === "number" &&
      !own &&
      (read.value < from || read.value > to)
    )
      setRanges((old) => ({
        ...old,
        [line.path]: automatic(line, read.value),
      }));
  }
  const slide = (line: NumberLine, value: number) => {
    const { from, to } = rangeOf(line);
    write(
      line,
      String(line.shape.real ? tidy(value, to - from) : Math.round(value)),
      false,
    );
  };
  const setRange = (line: NumberLine, next: OwnRange) =>
    setRanges((old) => ({ ...old, [line.path]: next }));

  const answer = outcome?.end.type === "done" ? outcome.answers[0] : undefined;
  const parts = answer ? partsOf(answer.result, program?.fn.answer) : [];
  const drawable = parts.filter(({ value }) => numberOf(value) !== undefined);
  const found = drawable.find(({ path }) => path === part) ?? drawable[0];
  // After a crash there is no answer, but the graph still has the others.
  const lastPart = useRef<{ path: string; shape?: (typeof parts)[0]["shape"] }>(
    undefined,
  );
  if (found) lastPart.current = found;
  const known = curve?.answers.find((one) => one);
  const drawn =
    found ??
    lastPart.current ??
    (known &&
      partsOf(known.result, program?.fn.answer).find(
        ({ value }) => numberOf(value) !== undefined,
      ));
  const pointsOf = (one: Curve | undefined): Point[] =>
    one && axisLine && one.axis === axisLine.path && drawn
      ? one.values.map((x, i) => ({
          x,
          y: numberOf(partAt(one.answers[i]?.result, drawn.path)),
        }))
      : [];
  const axisGiven = axisLine && given[programLines.indexOf(axisLine)];
  const old = !!problem || !complete;

  return (
    <section
      className="tryout"
      aria-label={t("Try this function")}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          close();
        }
      }}
    >
      <header>
        <ChartSpline />
        <b title={fn?.fullName ?? name}>{fn?.name ?? name}</b>
        <small role="status">{building ? t("Building…") : ""}</small>
        <IconButton label={t("Close")} onClick={close}>
          <X />
        </IconButton>
      </header>
      <div className="try-body">
        {problem && (
          <p className="bad" role="alert">
            {problem}
          </p>
        )}
        <div
          className={"try-answer" + (old ? " faded" : "")}
          data-testid="answer"
          aria-live="polite"
        >
          {outcome && !answer ? (
            <span className="bad">
              {outcome.end.type === "late"
                ? t("It didn't end after 3 seconds.")
                : t("It crashed with these values.")}
            </span>
          ) : answer?.result.kind === "threw" ? (
            <span className="bad">
              {answer.result.text
                ? t("It threw an exception: {words}", {
                    words: answer.result.text,
                  })
                : t("It threw an exception.")}
            </span>
          ) : parts.length === 1 && !parts[0].path ? (
            parts[0].value.kind !== "nothing" && (
              <output
                dir="ltr"
                className={
                  parts[0].value.kind === "truth"
                    ? parts[0].value.value
                      ? "is-true"
                      : "is-false"
                    : ""
                }
              >
                {parts[0].value.kind === "other"
                  ? t("Something that can't be shown here")
                  : parts[0].value.kind === "pointer"
                    ? t("An address")
                    : valueText(parts[0].value, parts[0].shape)}
              </output>
            )
          ) : (
            <div className="try-parts" dir="ltr">
              {parts.map(({ path, value, shape }) => (
                <button
                  key={path}
                  title={t("Draw this one")}
                  disabled={numberOf(value) === undefined}
                  aria-pressed={path === drawn?.path}
                  onClick={() => setPart(path)}
                >
                  <span>{path}</span> = <b>{valueText(value, shape) || "…"}</b>
                </button>
              ))}
            </div>
          )}
          {answer && program && (
            <Aftermath
              answer={answer}
              fn={program.fn}
              lines={program.lines}
              given={given}
            />
          )}
        </div>
        <div className="try-values">
          {lines.map((line, i) => (
            <Row
              key={line.path}
              line={line}
              text={textFor(lines, i)}
              range={isNumber(line) ? rangeOf(line) : undefined}
              isAxis={line.path === axisLine?.path}
              choose={() => setChosen(line.path)}
              write={(text) => write(line, text)}
              slide={(value) => isNumber(line) && slide(line, value)}
            />
          ))}
          {!lines.length && fn && (
            <p className="note">{t("It takes no values.")}</p>
          )}
        </div>
        {axisLine && range && drawn && fn?.answer && (
          <>
            <Graph
              points={pointsOf(curve)}
              before={pointsOf(before)}
              from={range.from}
              to={range.to}
              shape={axisLine.shape}
              answerShape={drawn.shape}
              now={axisGiven?.kind === "number" ? axisGiven.value : undefined}
              answer={found && numberOf(found.value)}
              faded={old}
              move={(value) => slide(axisLine, value)}
              zoom={(center, factor) => {
                if (axisLine.shape.truth || axisLine.shape.choices) return;
                setRange(axisLine, {
                  ...zoomRange(range, center, factor, axisLine.shape),
                  step: range.step,
                  own: true,
                });
              }}
            />
            {!axisLine.shape.truth && !axisLine.shape.choices && (
              <Axis
                key={axisLine.path}
                name={axisLine.path}
                shape={axisLine.shape}
                range={range}
                set={(next) => setRange(axisLine, { ...next, own: true })}
                automatic={() =>
                  setRange(
                    axisLine,
                    automatic(
                      axisLine,
                      axisGiven?.kind === "number" ? axisGiven.value : 5,
                    ),
                  )
                }
              />
            )}
            {larger && (
              <p className="note">
                {t(
                  "That would be more than 1000 answers, so the step is {step} now.",
                  { step: realText(larger) },
                )}
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

/** What the function printed, and what it changed behind a pointer. */
function Aftermath({
  answer,
  fn,
  lines,
  given,
}: {
  answer: Answer;
  fn: Fn;
  lines: Line[];
  given: (Given | undefined)[];
}) {
  const printed = answer.printed.split("\n");
  if (!printed.at(-1)) printed.pop();
  const changed = fn.parameters
    .filter(canChange)
    .flatMap((parameter, i) =>
      answer.changed[i]
        ? partsOf(answer.changed[i], parameter.shape, parameter.name)
        : [],
    )
    .filter(({ path, value }) => {
      const was = given[lines.findIndex((line) => line.path === path)];
      if (!was) return value.kind === "pointer";
      if (was.kind === "text")
        return value.kind !== "text" || value.text !== was.text;
      if (was.kind === "number")
        return !("value" in value) || Number(value.value) !== was.value;
      return (
        value.kind !== "list" ||
        value.items.length !== was.items.length ||
        value.items.some((item, i) => numberOf(item) !== Number(was.items[i]))
      );
    });
  if (!printed.length && !changed.length && fn.answer) return null;
  return (
    <dl dir="ltr">
      {changed.map(({ path, value, shape }) => (
        <div key={path}>
          <dt>{path}</dt>
          <dd>
            {value.kind === "pointer"
              ? t("An address")
              : valueText(value, shape)}
          </dd>
        </div>
      ))}
      {printed.length > 0 && (
        <div>
          <dt className="word">{t("prints")}</dt>
          <dd>
            {printed.slice(0, mostPrintedLines).join("\n")}
            {printed.length > mostPrintedLines && "\n…"}
          </dd>
        </div>
      )}
      {!fn.answer && !printed.length && !changed.length && (
        <div>
          <dd className="word">
            {t("It answers nothing and changes nothing here.")}
          </dd>
        </div>
      )}
    </dl>
  );
}

function Row({
  line,
  text,
  range,
  isAxis,
  choose,
  write,
  slide,
}: {
  line: Line;
  text: string;
  range?: Range;
  isAxis: boolean;
  choose: () => void;
  write: (text: string) => void;
  slide: (value: number) => void;
}) {
  const { path, shape } = line;
  const given = readGiven(shape, text);
  const value = given?.kind === "number" ? given.value : undefined;
  return (
    <div className="try-row">
      {shape.kind === "number" ? (
        <button
          className="try-name"
          dir="ltr"
          aria-pressed={isAxis}
          title={
            isAxis ? path : t("Show {name} below the graph", { name: path })
          }
          onClick={choose}
        >
          {path}
        </button>
      ) : (
        <span className="try-name" dir="ltr" title={path}>
          {path}
        </span>
      )}
      {shape.kind === "number" && shape.truth ? (
        <label className="try-switch">
          <input
            type="checkbox"
            role="switch"
            aria-label={path}
            checked={value === 1}
            onChange={(event) => write(event.target.checked ? "1" : "0")}
          />
          <code>{value === 1 ? "true" : "false"}</code>
        </label>
      ) : shape.kind === "number" && shape.choices ? (
        <div>
          <select
            dir="ltr"
            aria-label={path}
            value={value}
            onChange={(event) => write(event.target.value)}
          >
            {shape.choices.map((choice) => (
              <option key={choice.name} value={choice.value}>
                {choice.name}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div>
          {range && (
            <input
              type="range"
              // As the graph, also in languages from right to left.
              dir="ltr"
              aria-label={path}
              min={range.from}
              max={range.to}
              step={shape.kind === "number" && shape.real ? "any" : 1}
              value={value ?? range.from}
              onChange={(event) => slide(event.target.valueAsNumber)}
            />
          )}
          <input
            type="text"
            dir="ltr"
            className={range ? "short" : ""}
            aria-label={t("Value of {name}", { name: path })}
            aria-invalid={!given}
            spellCheck={false}
            value={text}
            onChange={(event) => write(event.target.value)}
          />
        </div>
      )}
    </div>
  );
}

/** Where the graph begins and ends, and how far one value is from the next. */
function Axis({
  name,
  shape,
  range,
  set,
  automatic,
}: {
  name: string;
  shape: NumberShape;
  range: OwnRange;
  set: (range: Range) => void;
  automatic: () => void;
}) {
  const { from, to, step } = range;
  const fits = (value: number) =>
    Number.isFinite(value) && (shape.real || Number.isInteger(value));
  return (
    <div className="try-axis">
      <header>
        <b dir="ltr" title={name}>
          {name}
        </b>
        <button disabled={!range.own} onClick={automatic}>
          {t("Automatic")}
        </button>
      </header>
      <AxisField
        label={t("From||range")}
        value={String(from)}
        accept={(value) => {
          if (value === undefined || !fits(value) || value >= to) return false;
          if (shape.unsigned && value < 0) return false;
          set({ from: value, to, step });
          return true;
        }}
      />
      <AxisField
        label={t("To||range")}
        value={String(to)}
        accept={(value) => {
          if (value === undefined || !fits(value) || value <= from)
            return false;
          set({ from, to: value, step });
          return true;
        }}
      />
      <AxisField
        label={t("Step||distance")}
        value={step === undefined ? "" : String(step)}
        placeholder={t("automatic")}
        accept={(value) => {
          if (value !== undefined && (!fits(value) || value <= 0)) return false;
          set({ from, to, step: value });
          return true;
        }}
      />
    </div>
  );
}

function AxisField({
  label,
  value,
  placeholder,
  accept,
}: {
  label: string;
  value: string;
  placeholder?: string;
  /** Uses it, or says no. Nothing written is `undefined`. */
  accept: (value: number | undefined) => boolean;
}) {
  // What is being written stays as it is until the person leaves the field.
  const [draft, setDraft] = useState<{ text: string; good: boolean }>();
  return (
    <label>
      {label}
      <input
        type="text"
        dir="ltr"
        inputMode="text"
        spellCheck={false}
        placeholder={placeholder}
        aria-invalid={draft ? !draft.good : false}
        value={draft?.text ?? value}
        onChange={({ target: { value: text } }) => {
          const number = numberIn(text);
          const good =
            text.trim() && number === undefined ? false : accept(number);
          setDraft({ text, good });
        }}
        onBlur={() => setDraft(undefined)}
      />
    </label>
  );
}

/** The value after it stayed the same for a while. */
function useSettled<T>(value: T, time: number) {
  const [settled, setSettled] = useState(value);
  useLayoutEffect(() => {
    if (value === settled) return;
    const timer = setTimeout(() => setSettled(value), time);
    return () => clearTimeout(timer);
  }, [value]);
  return settled;
}
