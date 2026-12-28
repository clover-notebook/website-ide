// Draws charts, plays sounds and shows the windows of programs below the cells, in the colors of VS Code.
import { describe, type Chart } from "../../../../src/charts";
import type { Series } from "../../../../src/model";
import type { Palette } from "../../../../src/themes";
import {
  measure,
  paint,
  readAt,
  seriesColor,
} from "../../../../src/ui/paintChart";
import { showGraphics } from "./graphics";
import styles from "./style.css?inline";

// The part of VS Code's interface for renderers that this uses.
export type RendererContext = {
  postMessage?: (message: unknown) => void;
  onDidReceiveMessage?: (listen: (message: unknown) => void) => {
    dispose: () => void;
  };
};
export type OutputItem = {
  id: string;
  mime: string;
  metadata?: unknown;
  json: () => unknown;
  data: () => Uint8Array<ArrayBuffer>;
};

function colors(element: Element) {
  const all = getComputedStyle(element);
  const color = (...names: string[]) => {
    for (const name of names) {
      const value = all.getPropertyValue("--vscode-" + name).trim();
      if (value) return value;
    }
    return all.color;
  };
  const text = color("editor-foreground", "foreground");
  // The other colors belong to parts that no chart has.
  return {
    fg: text,
    soft: color("foreground"),
    muted: color("descriptionForeground"),
    cell: color("notebook-outputContainerBackgroundColor", "editor-background"),
    edge: color("editorIndentGuide-background1", "widget-border"),
    line: color("editorIndentGuide-activeBackground1", "widget-border"),
    pick: color("list-hoverBackground"),
    accent: color("focusBorder"),
  } as Palette;
}

function chartElement(chart: Chart, listen: (stop: () => void) => void) {
  const figure = document.createElement("figure");
  figure.className = "clover-chart";
  const legend = document.createElement("div");
  legend.className = "legend";
  const canvas = document.createElement("canvas");
  canvas.setAttribute("role", "img");
  canvas.setAttribute("aria-label", describe(chart));
  const probe = document.createElement("div");
  probe.className = "probe";
  probe.hidden = true;
  figure.append(legend, canvas, probe);

  let hidden: string[] = [];
  let pointer: { x: number; y: number } | undefined;
  let size = { width: 0, height: 0 };
  let view = measure(chart, hidden);

  function draw() {
    if (!size.width) return;
    const scale = devicePixelRatio || 1;
    canvas.width = size.width * scale;
    canvas.height = size.height * scale;
    const context = canvas.getContext("2d")!;
    context.scale(scale, scale);
    paint(context, view, size, colors(figure), pointer);
    const reading = pointer && readAt(view, size, pointer);
    probe.hidden = !reading;
    if (!reading || !pointer) return;
    probe.replaceChildren(
      ...[
        reading.title,
        ...reading.rows.map(({ name, value }) => `${name}  ${value}`),
      ].map((text) => {
        const row = document.createElement("div");
        row.textContent = text;
        return row;
      }),
    );
    const right = pointer.x > size.width / 2;
    probe.style.left = right ? "" : pointer.x + 14 + "px";
    probe.style.right = right ? size.width - pointer.x + 14 + "px" : "";
  }

  if (chart.kind !== "heatmap")
    chart.series.forEach(({ name }, index) => {
      const button = document.createElement("button");
      const mark = document.createElement("i");
      mark.style.background = seriesColor(index);
      button.append(mark, name);
      button.title = `Show or hide ${name}`;
      button.setAttribute("aria-pressed", "true");
      button.onclick = () => {
        hidden = hidden.includes(name)
          ? hidden.filter((other) => other !== name)
          : [...hidden, name];
        button.setAttribute("aria-pressed", String(!hidden.includes(name)));
        view = measure(chart, hidden);
        draw();
      };
      legend.append(button);
    });
  else legend.append(chart.name);

  canvas.onpointermove = (event) => {
    pointer = { x: event.offsetX, y: event.offsetY };
    draw();
  };
  canvas.onpointerleave = () => {
    pointer = undefined;
    draw();
  };
  const sizes = new ResizeObserver(([entry]) => {
    size = {
      width: entry.contentRect.width,
      height: entry.contentRect.height,
    };
    draw();
  });
  sizes.observe(canvas);
  // VS Code changes these when its theme changes.
  const themes = new MutationObserver(draw);
  themes.observe(document.body, { attributeFilter: ["class"] });
  themes.observe(document.documentElement, { attributeFilter: ["style"] });
  listen(() => {
    sizes.disconnect();
    themes.disconnect();
  });
  return figure;
}

const cleanups = new Map<string, (() => void)[]>();
function clean(id: string) {
  cleanups.get(id)?.forEach((stop) => stop());
  cleanups.delete(id);
}

function showCharts(item: OutputItem, stops: (() => void)[]) {
  const { series, charts = [] } = item.json() as {
    series: Series[];
    charts?: Chart[];
  };
  const all: Chart[] = series.length
    ? [{ kind: "lines", series }, ...charts]
    : charts;
  return all.map((chart) => chartElement(chart, (stop) => stops.push(stop)));
}

function showSound(item: OutputItem, stops: (() => void)[]) {
  const url = URL.createObjectURL(
    new Blob([item.data()], { type: "audio/wav" }),
  );
  stops.push(() => URL.revokeObjectURL(url));
  const { title } = (item.metadata ?? {}) as { title?: string };
  const figure = document.createElement("figure");
  figure.className = "clover-sound";
  if (title) {
    const caption = document.createElement("figcaption");
    caption.textContent = title;
    figure.append(caption);
  }
  const audio = document.createElement("audio");
  audio.controls = true;
  audio.src = url;
  figure.append(audio);
  return [figure];
}

export const activate = (context: RendererContext) => ({
  renderOutputItem(item: OutputItem, element: HTMLElement) {
    clean(item.id);
    const stops: (() => void)[] = [];
    cleanups.set(item.id, stops);
    const style = document.createElement("style");
    style.textContent = styles;
    const shown = item.mime.endsWith("sound")
      ? showSound(item, stops)
      : item.mime.endsWith("graphics+json")
        ? showGraphics(context, item, stops)
        : showCharts(item, stops);
    element.replaceChildren(style, ...shown);
  },
  disposeOutputItem(id?: string) {
    if (id !== undefined) clean(id);
    else [...cleanups.keys()].forEach(clean);
  },
});
