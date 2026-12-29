// The charts a program can draw, and how saved ones are read back.
// src/ui/Plot.tsx shows them, and paintChart.ts draws them.
import type { Series } from "./model.ts";
import { t } from "./i18n/translate.ts";

export type Values = { name: string; values: number[] };
export type Bars = { name: string; values: (number | null)[] };
export type ChartData =
  | { kind: "lines"; series: Series[] }
  // One value per label for each series. null leaves a gap.
  | { kind: "bars"; labels: string[]; series: Bars[] }
  | { kind: "histogram"; bins?: number; series: Values[] }
  // Row by row. null is a value without a color, such as NaN.
  | {
      kind: "heatmap";
      name: string;
      columns: number;
      values: (number | null)[];
    };
export type Chart = { title?: string; x?: string; y?: string } & ChartData;

export const chartLimits = {
  charts: 16,
  series: 16,
  points: 20_000,
  labels: 200,
  bins: 200,
  cells: 65_536,
  name: 512,
};

export type Range = [from: number, to: number];
export type Bin = { from: number; to: number; counts: number[] };

export function describe(chart: Chart) {
  const names =
    chart.kind === "heatmap"
      ? chart.name
      : chart.series.map((s) => s.name).join(", ");
  const kind = {
    lines: t("Line plot of {names}", { names }),
    bars: t("Bar chart of {names}", { names }),
    histogram: t("Histogram of {names}", { names }),
    heatmap: t("Heatmap of {names}", { names }),
  }[chart.kind];
  return `${chart.title ? chart.title + ". " : ""}${kind}`;
}

const isText = (value: unknown): value is string =>
  typeof value === "string" && value.length <= chartLimits.name;
const isList = (value: unknown, limit: number): value is unknown[] =>
  Array.isArray(value) && value.length <= limit;
const isSparse = (value: unknown, limit: number): value is (number | null)[] =>
  isList(value, limit) && value.every((n) => n === null || Number.isFinite(n));
const isNumbers = (value: unknown, limit: number): value is number[] =>
  isList(value, limit) && value.every(Number.isFinite);

export function readSeries(value: unknown): Series[] {
  if (!isList(value, chartLimits.series))
    throw Error(t("Invalid cell output."));
  return value.map((item) => {
    const s = item as Series | null;
    if (
      !s ||
      !isText(s.name) ||
      !isList(s.points, chartLimits.points) ||
      !s.points.every((p) => isNumbers(p, 2) && p.length === 2)
    )
      throw Error(t("Invalid plot data."));
    return { name: s.name, points: s.points };
  });
}

// Saved charts come from files, so keep only fields that are known and valid.
function readChart(value: unknown): Chart {
  const invalid = () => Error(t("Invalid chart data."));
  if (!value || typeof value !== "object") throw invalid();
  const chart = value as Record<string, unknown>;
  const titles: Pick<Chart, "title" | "x" | "y"> = {};
  for (const key of ["title", "x", "y"] as const) {
    const text = chart[key];
    if (text === undefined) continue;
    if (!isText(text)) throw invalid();
    titles[key] = text;
  }
  const named = <T>(valid: (values: unknown) => values is T) => {
    if (!isList(chart.series, chartLimits.series)) throw invalid();
    return chart.series.map((item) => {
      const s = item as { name?: unknown; values?: unknown } | null;
      if (!s || !isText(s.name) || !valid(s.values)) throw invalid();
      return { name: s.name, values: s.values };
    });
  };
  switch (chart.kind) {
    case "lines":
      return { ...titles, kind: "lines", series: readSeries(chart.series) };
    case "bars": {
      const { labels } = chart;
      if (!isList(labels, chartLimits.labels) || !labels.every(isText))
        throw invalid();
      const series = named(
        (values): values is (number | null)[] =>
          isSparse(values, chartLimits.labels) &&
          values.length === labels.length,
      );
      return { ...titles, kind: "bars", labels, series };
    }
    case "histogram": {
      const bins = chart.bins as number | undefined;
      if (
        bins !== undefined &&
        !(Number.isInteger(bins) && bins > 0 && bins <= chartLimits.bins)
      )
        throw invalid();
      const series = named((values) => isNumbers(values, chartLimits.points));
      return { ...titles, kind: "histogram", bins, series };
    }
    case "heatmap": {
      const { name, values } = chart;
      const columns = chart.columns as number;
      if (
        !isText(name) ||
        !isSparse(values, chartLimits.cells) ||
        !Number.isInteger(columns) ||
        columns < 1 ||
        !values.length ||
        values.length % columns
      )
        throw invalid();
      return { ...titles, kind: "heatmap", name, columns, values };
    }
  }
  throw invalid();
}
export function readCharts(value: unknown): Chart[] {
  if (!isList(value, chartLimits.charts)) throw Error(t("Invalid chart data."));
  return value.map(readChart);
}
