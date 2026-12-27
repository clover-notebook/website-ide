// Draws a chart on a canvas and tells what is under the pointer. The code is in
// clover-libraries, because the web page that plot.h saves in every other
// program contains it too. So a chart looks the same everywhere: change it
// there. This adds the types and our translations.
import * as drawing from "../../libraries/clover/plot/chart.js";
import type { Bin, Chart, Range, Values } from "../charts.ts";
import type { Palette } from "../themes.ts";
import { t } from "../i18n/translate.ts";

export type View = {
  chart: Chart;
  // Visible series, by their position in the chart, so colors never move.
  active: number[];
  x: Range;
  y: Range;
  bins: Bin[];
};
export type Size = { width: number; height: number };
export type Reading = {
  title: string;
  rows: { name: string; value: string }[];
  marks: { series: number; x: number; y: number }[];
  // The highlighted label, bin or heatmap cell
  slot?: number;
};
type Pointer = { x: number; y: number };

export const seriesColor: (index: number) => string = drawing.seriesColor;
export const rangeOf = drawing.rangeOf as (values: number[]) => Range;
export const ticks: (range: Range, count: number) => number[] = drawing.ticks;
export const histogram: (series: Values[], count?: number) => Bin[] =
  drawing.histogram;
export const measure = drawing.measure as (
  chart: Chart,
  hidden: string[],
) => View;
export const paint: (
  c: CanvasRenderingContext2D,
  view: View,
  size: Size,
  colors: Palette,
  pointer?: Pointer,
) => void = drawing.paint;

export function readAt(
  view: View,
  size: Size,
  pointer: Pointer,
): Reading | undefined {
  return drawing.readAt(view, size, pointer, {
    cell: (row: number, column: number) =>
      t("row {row}, column {column}", { row, column }),
    between: (from: string, to: string) => t("{from} to {to}", { from, to }),
    nothing: t("no value"),
  });
}
