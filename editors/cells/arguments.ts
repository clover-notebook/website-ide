// The options for GCC and Clang.
import type { Language } from "../../src/language.ts";
import type { CppStandard, Standard } from "../../src/model.ts";
import { warningFlags, type Strictness } from "../../src/strictness.ts";

export type BuildOptions = {
  standard: Standard;
  cppStandard: CppStandard;
  warnings: Strictness;
  optimization: string;
  compilerArgs: string[];
  linkerArgs: string[];
  include: string[];
  defines: string[];
  sanitizers: boolean;
};

// Older versions only know a new standard by its first name, and newer ones
// still understand that name.
const earlyNames: Record<string, string> = {
  c23: "c2x",
  gnu23: "gnu2x",
  "c++23": "c++2b",
  "gnu++23": "gnu++2b",
  "c++26": "c++2c",
  "gnu++26": "gnu++2c",
};
export const standardOption = (standard: string) =>
  "-std=" + (earlyNames[standard] ?? standard);

const sanitizers = ["-fsanitize=address,undefined", "-fno-omit-frame-pointer"];

export function compileArguments(
  options: BuildOptions,
  language: Language,
  kind: "gcc" | "clang",
  // The folders of the notebook and its project, for #include "…".
  quoted: string[],
  // The headers that come with the notebook.
  bundled: string,
) {
  return [
    standardOption(language === "c" ? options.standard : options.cppStandard),
    "-O" + options.optimization,
    "-g",
    ...warningFlags(options.warnings, true),
    "-fdiagnostics-color=never",
    // Every step of a session is inside the one before it.
    ...(kind === "clang" ? ["-fbracket-depth=2048"] : []),
    "-DCLOVER_NOTEBOOK",
    // These only mean something in WebAssembly.
    "-Dimport_module(name)=",
    "-Dimport_name(name)=",
    ...options.defines.map((define) => "-D" + define),
    ...quoted.flatMap((folder) => ["-iquote", folder]),
    ...options.include.flatMap((folder) => ["-I", folder]),
    // Last, so that a header that is installed here wins.
    "-idirafter",
    bundled,
    ...(options.sanitizers ? sanitizers : []),
    ...options.compilerArgs,
  ];
}

export const linkArguments = (options: BuildOptions, platform: string) => [
  ...(options.sanitizers ? sanitizers.slice(0, 1) : []),
  ...options.linkerArgs,
  // C keeps its mathematics in a library of its own there.
  ...(platform === "win32" ? [] : ["-lm"]),
];

const reading =
  /\b(scanf|vscanf|fscanf|getchar|getc|fgetc|gets|fgets|getline|getdelim|fread|read|cin|wcin|stdin|scanf_s|gets_s|_getch|getch)\b/;
/** Whether code seems to read what the user types. */
export const readsInput = (code: string) => reading.test(code);

/** How a notebook can get the same time again, as clover_clocks.c explains. */
export type Clocks = "linker" | "header" | "none";
export const clocksFor = (target: string): Clocks =>
  /apple|darwin/.test(target)
    ? "header"
    : /msvc/.test(target)
      ? "none"
      : "linker";

const unixNames =
  "time clock clock_gettime timespec_get gettimeofday nanosleep usleep sleep clock_nanosleep thrd_sleep";
const windowsNames = "time _time64 clock __imp__time64 __imp_clock __imp_Sleep";
const gccNames =
  "_ZNSt6chrono3_V212system_clock3nowEv _ZNSt6chrono3_V212steady_clock3nowEv _ZNSt13random_device9_M_getvalEv";
const llvmNames =
  "_ZNSt3__16chrono12system_clock3nowEv _ZNSt3__16chrono12steady_clock3nowEv _ZNSt3__113random_deviceclEv";

/** For the linker, so that our functions take the place of these. */
export function clockArguments(windows: boolean, libstdcxx: boolean) {
  const names = windows
    ? windowsNames + (libstdcxx ? " " + gccNames : "")
    : `${unixNames} ${gccNames} ${llvmNames}`;
  return names.split(" ").map((name) => "-Wl,--wrap=" + name);
}
