import * as vscode from "vscode";
import {
  defaults,
  restoreCppStandard,
  restoreStandard,
  type CppStandard,
  type Standard,
} from "../../../src/model";
import { restoreStrictness, type Strictness } from "../../../src/strictness";
import { Project } from "./project";

export type NotebookSettings = {
  standard: Standard;
  cppStandard: CppStandard;
  warnings: Strictness;
  optimization: "0" | "1" | "2" | "3" | "s";
  compilerArgs: string[];
  linkerArgs: string[];
  includePath: string[];
  defines: string[];
  programArgs: string[];
  cwd: string;
  env: Record<string, string>;
  sanitizers: boolean;
  // In seconds. 0 has no limit.
  timeLimit: number;
};

const texts = (value: unknown) =>
  Array.isArray(value) ? value.filter((v) => typeof v === "string") : [];

/** The settings for one notebook, whose folder can have its own. */
export function settingsFor(uri: vscode.Uri): NotebookSettings {
  const settings = vscode.workspace.getConfiguration("cloverNotebook", uri);
  const { root } = new Project(uri);
  const beside =
    uri.scheme === "untitled" ? root : vscode.Uri.joinPath(uri, "..");
  // The variables that people know from other extensions.
  const filled = (text: string) =>
    text
      .replaceAll("${workspaceFolder}", root.fsPath)
      .replaceAll("${fileDirname}", beside.fsPath)
      .replace(/\$\{env:(\w+)\}/g, (_, name) => process.env[name] ?? "");
  const list = (name: string) => texts(settings.get(name)).map(filled);
  const env = settings.get<Record<string, unknown>>("env") ?? {};
  return {
    standard: restoreStandard(settings.get("cStandard")),
    cppStandard: restoreCppStandard(settings.get("cppStandard")),
    warnings: restoreStrictness({ strictness: settings.get("warnings") }),
    optimization: settings.get("optimization") ?? "0",
    compilerArgs: list("compilerArgs"),
    linkerArgs: list("linkerArgs"),
    includePath: list("includePath"),
    defines: list("defines"),
    programArgs: list("programArgs"),
    cwd: filled(settings.get("cwd") ?? ""),
    env: Object.fromEntries(
      Object.entries(env)
        .filter(([, value]) => typeof value === "string")
        .map(([name, value]) => [name, filled(value as string)]),
    ),
    sanitizers: settings.get("sanitizers") === true,
    timeLimit: Math.max(0, Number(settings.get("timeLimit")) || 0),
  };
}

/** What the built-in compiler expects, which is the one of the website. */
export const builtInSettings = (settings: NotebookSettings) => ({
  ...defaults,
  standard: settings.standard,
  cppStandard: settings.cppStandard,
  strictness: settings.warnings,
  optimization: settings.optimization,
  runChecks: settings.sanitizers,
});
