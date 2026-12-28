import * as vscode from "vscode";
import {
  decodeNotebook,
  serialize,
  type Cell,
  type Doc,
  type Kind,
  type Output,
} from "../../../src/model";
import { languageOf, type Language } from "../../../src/language";
import { Project } from "./project";

/** What the notebook and its cells keep besides their text. */
export type NotebookMetadata = {
  executionMode?: Doc["executionMode"];
  // Only of a C++ notebook that is a .ccnb file.
  language?: Language;
};
export type CellMetadata = {
  kind?: Extract<Kind, "declarations">;
  // The same after the cell moves, which makes a new one for VS Code.
  id?: string;
};
// Of each output. `ran` is the code that made it: after a change of the cell, its
// output is an old one. `extra` marks a text of ours that no file gets.
export type OutputMetadata = {
  ran?: string;
  stale?: boolean;
  extra?: boolean;
  title?: string;
  width?: number;
  height?: number;
};

export const chartsType = "application/vnd.clover-notebook.charts+json";
export const soundType = "application/vnd.clover-notebook.sound";
export const graphicsType = "application/vnd.clover-notebook.graphics+json";
const stdout = "application/vnd.code.notebook.stdout";
const stderr = "application/vnd.code.notebook.stderr";

type Charts = Pick<Output, "series" | "charts">;
const { stdout: plain, stderr: wrong, json } = vscode.NotebookCellOutputItem;

export const textOutput = (
  text: string,
  error: boolean,
  metadata: OutputMetadata,
) =>
  new vscode.NotebookCellOutput([error ? wrong(text) : plain(text)], metadata);
export const chartsOutput = (charts: Charts, metadata: OutputMetadata) =>
  new vscode.NotebookCellOutput([json(charts, chartsType)], metadata);
export const pictureOutput = (
  { title, width, height, png }: NonNullable<Output["pictures"]>[number],
  metadata: OutputMetadata,
) =>
  new vscode.NotebookCellOutput(
    [
      new vscode.NotebookCellOutputItem(
        Buffer.from(png, "base64"),
        "image/png",
      ),
    ],
    { ...metadata, title, width, height },
  );

function outputsOf(output: Output, source: string) {
  const metadata: OutputMetadata = output.stale
    ? { stale: true }
    : { ran: source };
  const { text, error, series, charts, pictures = [] } = output;
  return [
    ...(text ? [textOutput(text, !!error, metadata)] : []),
    ...(series.length || charts?.length
      ? [chartsOutput({ series, charts }, metadata)]
      : []),
    ...pictures.map((picture) => pictureOutput(picture, metadata)),
  ];
}

/** Puts what VS Code shows below a cell in the form of the file. */
export function readOutputs(
  outputs: readonly vscode.NotebookCellOutput[],
  source: string,
): Output | undefined {
  const result: Output = { text: "", series: [] };
  const kept = outputs.filter(({ metadata }) => !metadata?.extra);
  if (!kept.length) return;
  for (const { items, metadata } of kept) {
    const { ran, stale, title, width, height } = (metadata ??
      {}) as OutputMetadata;
    if (stale || (ran !== undefined && ran !== source)) result.stale = true;
    for (const { mime, data } of items) {
      if (mime === stdout || mime === stderr) {
        result.text += Buffer.from(data).toString();
        if (mime === stderr) result.error = true;
      } else if (mime === chartsType) {
        const charts = JSON.parse(Buffer.from(data).toString()) as Charts;
        result.series = [...result.series, ...charts.series];
        if (charts.charts?.length)
          result.charts = [...(result.charts ?? []), ...charts.charts];
      } else if (mime === "image/png" && width && height)
        (result.pictures ??= []).push({
          title: title ?? "",
          width,
          height,
          png: Buffer.from(data).toString("base64"),
        });
    }
  }
  return result;
}

const markup = vscode.NotebookCellKind.Markup;
export const languageId = (language: Language) =>
  language === "c++" ? "cpp" : "c";

export class CloverSerializer implements vscode.NotebookSerializer {
  /** `language` is the one that the name of the file stands for. */
  constructor(private readonly language: Language) {}

  deserializeNotebook(content: Uint8Array): vscode.NotebookData {
    const text = new TextDecoder().decode(content);
    // A new file is an empty notebook.
    const { cells, executionMode, language } = text.trim()
      ? decodeNotebook(text)
      : { cells: [], executionMode: "free" as const, language: undefined };
    const data = new vscode.NotebookData(
      cells.map(({ kind, source, output, id }) => {
        const cell =
          kind === "markdown"
            ? new vscode.NotebookCellData(markup, source, "markdown")
            : new vscode.NotebookCellData(
                vscode.NotebookCellKind.Code,
                source,
                languageId(language ?? this.language),
              );
        cell.metadata = {
          id,
          ...(kind === "declarations" && { kind }),
        } satisfies CellMetadata;
        if (output) cell.outputs = outputsOf(output, source);
        return cell;
      }),
    );
    data.metadata = {
      executionMode,
      ...(language && { language }),
    } satisfies NotebookMetadata;
    return data;
  }

  serializeNotebook(data: vscode.NotebookData): Uint8Array {
    const { executionMode, language } = (data.metadata ??
      {}) as NotebookMetadata;
    const cells: Cell[] = data.cells.map((cell) => {
      const source = cell.value.replaceAll("\r\n", "\n");
      const { kind = "code" } = (cell.metadata ?? {}) as CellMetadata;
      return {
        id: "",
        kind: cell.kind === markup ? "markdown" : kind,
        source,
        output: cell.outputs && readOutputs(cell.outputs, source),
      };
    });
    const text = serialize({
      id: "",
      name: "",
      source: "",
      cells,
      executionMode,
      language,
    });
    return new TextEncoder().encode(text);
  }
}

/** The notebook as Clover Notebook sees it. */
export function docOf(notebook: vscode.NotebookDocument, name: string): Doc {
  const { executionMode, language } = notebook.metadata as NotebookMetadata;
  const known = new Set<string>();
  return {
    id: notebook.uri.toString(),
    name,
    source: "",
    executionMode,
    language: notebook.notebookType === "clover-cpp" ? "c++" : language,
    cells: notebook.getCells().map((cell) => {
      const { kind = "code", id } = cell.metadata as CellMetadata;
      // A copy of a cell has its identity too.
      const own = id && !known.has(id) ? id : cell.document.uri.toString();
      known.add(own);
      return {
        id: own,
        kind: cell.kind === markup ? "markdown" : kind,
        source: cell.document.getText().replaceAll("\r\n", "\n"),
      };
    }),
  };
}

/** The notebook, the project around it and its name there. */
export function describe(notebook: vscode.NotebookDocument) {
  const project = new Project(notebook.uri);
  const name =
    project.pathOf(notebook.uri) ??
    (notebook.notebookType === "clover-cpp"
      ? "notebook.cppcnb"
      : "notebook.ccnb");
  const doc = docOf(notebook, name);
  return { project, name, doc, language: languageOf(doc) };
}
