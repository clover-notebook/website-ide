import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { t } from "../../i18n/translate";
import {
  heightsOf,
  namesOf,
  piecesOf,
  showsDots,
  stairsOf,
  ticksIn,
  type Point,
} from "../../tryout/graph";
import type { NumberShape, Shape } from "../../tryout/shapes";
import { realText } from "../../tryout/values";
import { interfaceScale } from "../scale";

const height = 200;
const clampTo = (value: number, low: number, high: number) =>
  Math.min(high, Math.max(low, value));

/** The answers for many values of one parameter. */
export function Graph({
  points,
  before,
  from,
  to,
  shape,
  answerShape,
  now,
  answer,
  faded,
  move,
  zoom,
}: {
  points: Point[];
  /** The answers before the code changed. */
  before: Point[];
  from: number;
  to: number;
  shape: NumberShape;
  answerShape?: Shape;
  now?: number;
  answer?: number;
  faded: boolean;
  /** The person points at another value. */
  move: (value: number) => void;
  /** Shows more or less around this value. */
  zoom: (center: number, factor: number) => void;
}) {
  const area = useRef<HTMLDivElement>(null);
  const [{ width, scale }, setSize] = useState({ width: 0, scale: 1 });
  const clip = useId();
  useLayoutEffect(() => {
    const node = area.current!;
    const measure = () =>
      setSize({ width: node.clientWidth, scale: interfaceScale(node) });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const xNames = namesOf(shape);
  const yNames = namesOf(answerShape);
  // Names stand beside each other, however far apart their values are.
  const place = (value: number) =>
    xNames ? xNames.findIndex((one) => one.value === value) : value;
  const [low, high] = xNames ? [-0.5, xNames.length - 0.5] : [from, to];
  const row = (value: number) =>
    yNames ? yNames.findIndex((one) => one.value === value) : value;
  const placed = (list: Point[]) =>
    list.map(({ x, y }) => ({
      x: place(x),
      y: y === undefined || (yNames && row(y) < 0) ? undefined : row(y),
    }));
  const [shown, old] = [placed(points), placed(before)];
  const heights = yNames
    ? { low: 0, high: yNames.length - 1 }
    : heightsOf([...shown, ...old], place(now ?? from), high - low);

  const longest = Math.max(
    3,
    ...(yNames ?? []).map(({ name }) => Math.min(name.length, 12)),
  );
  const left = (yNames ? longest * 7 + 10 : 52) * scale;
  const [right, top, bottom] = [10 * scale, 10 * scale, 22 * scale];
  const [wide, tall] = [width - left - right, height * scale - top - bottom];
  const x = (value: number) => left + ((value - low) / (high - low)) * wide;
  const room = heights
    ? (heights.high - heights.low) * (yNames ? 0.35 : 0.08)
    : 1;
  const [least, most] = heights
    ? [heights.low - room, heights.high + room]
    : [0, 1];
  const y = (value: number) =>
    // Far outside is far enough. Too large numbers aren't drawn right.
    clampTo(
      top + ((most - value) / (most - least)) * tall,
      -4 * height * scale,
      5 * height * scale,
    );

  const valueAt = (clientX: number) => {
    const box = area.current!.getBoundingClientRect();
    const at = low + ((clientX - box.left - left) / wide) * (high - low);
    return xNames
      ? xNames[clampTo(Math.round(at), 0, xNames.length - 1)].value
      : clampTo(at, from, to);
  };
  const latest = useRef({ valueAt, zoom });
  latest.current = { valueAt, zoom };
  useEffect(() => {
    const node = area.current!;
    const wheel = (event: WheelEvent) => {
      // With Ctrl, the browser itself becomes larger or smaller.
      if (!event.deltaY || event.ctrlKey) return;
      event.preventDefault();
      const { valueAt, zoom } = latest.current;
      zoom(valueAt(event.clientX), event.deltaY > 0 ? 1.25 : 0.8);
    };
    node.addEventListener("wheel", wheel, { passive: false });
    return () => node.removeEventListener("wheel", wheel);
  }, []);

  function draw(list: Point[], className: string) {
    if (yNames || xNames) {
      const stairs = stairsOf(list, low, high);
      return (
        <g className={className}>
          {answerShape?.kind === "number" &&
            answerShape.truth &&
            stairs
              .filter((step) => step.y > 0)
              .map((step) => (
                <rect
                  key={step.from}
                  className="true"
                  x={x(step.from)}
                  width={Math.max(0, x(step.to) - x(step.from))}
                  y={y(step.y)}
                  height={Math.max(0, y(0) - y(step.y))}
                />
              ))}
          {/* Names have nothing between them, so nothing leads to the next. */}
          <path
            d={stairs
              .map((step, i) => {
                const joined = !xNames && i && stairs[i - 1].to === step.from;
                return `${joined ? "L" : "M"}${x(step.from + (xNames ? 0.12 : 0))} ${y(step.y)}H${x(step.to - (xNames ? 0.12 : 0))}`;
              })
              .join("")}
          />
        </g>
      );
    }
    return (
      <g className={className}>
        <path
          d={piecesOf(list)
            .map(
              (piece) =>
                "M" +
                piece.map((one) => `${x(one.x)} ${y(one.y)}`).join("L") +
                // One alone would be nothing.
                (piece.length === 1 ? "h0.01" : ""),
            )
            .join("")}
        />
        {showsDots(shape, list) &&
          list.map(
            (one) =>
              one.y !== undefined &&
              Number.isFinite(one.y) && (
                <circle
                  key={one.x}
                  cx={x(one.x)}
                  cy={y(one.y)}
                  r={2.6 * scale}
                />
              ),
          )}
      </g>
    );
  }

  const current = now === undefined ? undefined : place(now);
  const drag = (event: React.PointerEvent) => {
    if (event.buttons & 1) move(valueAt(event.clientX));
  };
  return (
    <div
      ref={area}
      dir="ltr"
      className={"try-graph" + (faded ? " faded" : "")}
      style={{ height: height * scale }}
      onPointerDown={(event) => {
        if (event.button) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag(event);
      }}
      onPointerMove={drag}
    >
      {width > 0 && (
        <svg
          width={width}
          height={height * scale}
          role="img"
          aria-label={t("The answers for many values")}
        >
          <clipPath id={clip}>
            <rect
              x={left}
              y={0}
              width={Math.max(0, wide)}
              height={top + tall}
            />
          </clipPath>
          {(xNames
            ? xNames.map(({ name }, i) => ({ at: i, name }))
            : ticksIn(low, high, 5, !shape.real).map((at) => ({
                at,
                name: realText(at),
              }))
          ).map(({ at, name }) => (
            <text
              key={at}
              className="below"
              x={x(at)}
              y={height * scale - 6 * scale}
            >
              {name.slice(0, 12)}
            </text>
          ))}
          {heights &&
            (yNames
              ? yNames.map(({ name }, i) => ({ at: i, name }))
              : ticksIn(least, most, 5, false).map((at) => ({
                  at,
                  name: realText(at),
                }))
            ).map(({ at, name }) => (
              <g key={at}>
                <line
                  className={at === 0 && !yNames ? "zero" : ""}
                  x1={left}
                  x2={left + wide}
                  y1={y(at)}
                  y2={y(at)}
                />
                <text className="beside" x={left - 6 * scale} y={y(at)}>
                  {name.slice(0, 12)}
                </text>
              </g>
            ))}
          <g clipPath={`url(#${clip})`}>
            {current !== undefined && current >= low && current <= high && (
              <line
                className="now"
                x1={x(current)}
                x2={x(current)}
                y1={0}
                y2={top + tall}
              />
            )}
            {heights && draw(old, "before")}
            {heights && draw(shown, "curve")}
            {heights &&
              current !== undefined &&
              answer !== undefined &&
              Number.isFinite(answer) &&
              current >= low &&
              current <= high && (
                <circle
                  className="now"
                  cx={x(current)}
                  cy={y(row(answer))}
                  r={4.5 * scale}
                />
              )}
          </g>
        </svg>
      )}
    </div>
  );
}
