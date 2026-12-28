// Finds the compilers of this computer.
import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, readdir, realpath } from "node:fs/promises";
import { basename, delimiter, dirname, isAbsolute, join } from "node:path";

export type Compiler = {
  // What people see, such as "GCC 14.2.0".
  name: string;
  kind: "gcc" | "clang";
  // The one for C, and the one for C++ if there is one.
  c?: string;
  cpp?: string;
};

const program =
  /^(?:[\w.]+-(?:linux|w64|apple|pc)[\w.-]*-)?(gcc|g\+\+|clang|clang\+\+)(-\d+(?:\.\d+)*)?(\.exe)?$/i;
const isCpp = (path: string) => /\+\+/.test(basename(path));

const usualFolders: Partial<Record<NodeJS.Platform, string[]>> = {
  win32: [
    "C:\\msys64\\ucrt64\\bin",
    "C:\\msys64\\clang64\\bin",
    "C:\\msys64\\mingw64\\bin",
    "C:\\mingw64\\bin",
    "C:\\MinGW\\bin",
    "C:\\Program Files\\LLVM\\bin",
  ],
  darwin: [
    "/opt/homebrew/bin",
    "/opt/homebrew/opt/llvm/bin",
    "/usr/local/bin",
    "/usr/local/opt/llvm/bin",
    "/usr/bin",
  ],
  linux: ["/usr/bin", "/usr/local/bin"],
};

const ask = (path: string, args: string[]) =>
  new Promise<string>((resolve) => {
    execFile(
      path,
      args,
      {
        timeout: 10_000,
        windowsHide: true,
        env: { ...process.env, LC_ALL: "C" },
      },
      (error, stdout) => resolve(error ? "" : stdout),
    );
  });

/** Reads what a compiler says about itself with --version. */
export function describeCompiler(banner: string) {
  const clang = /\b(Apple )?clang version (\d[\w.]*)/.exec(banner);
  if (clang)
    return {
      kind: "clang" as const,
      name: `${clang[1] ?? ""}Clang ${clang[2]}`,
    };
  // "gcc (Ubuntu 13.3.0-6ubuntu2) 13.3.0", and the same for g++ and gcc-13.
  const gcc = /^\S*(?:gcc|g\+\+)\S* \(.*\) (\d+\.\d+(?:\.\d+)?)/im.exec(banner);
  if (gcc) return { kind: "gcc" as const, name: `GCC ${gcc[1]}` };
}

/** `added` are paths that the user gave. Those come first. */
export async function findCompilers(added: string[] = []): Promise<Compiler[]> {
  // Without the command line tools of Apple, their clang only opens a window
  // that wants to install them.
  const bare =
    process.platform === "darwin" &&
    !(await ask("/usr/bin/xcode-select", ["-p"])).trim();
  const folders = [
    ...(process.env.PATH ?? "").split(delimiter),
    ...(usualFolders[process.platform] ?? []),
  ].filter(
    // Never one that depends on where the editor was started.
    (folder) => isAbsolute(folder) && !(bare && folder === "/usr/bin"),
  );
  const paths = added.filter((path) => isAbsolute(path));
  for (const folder of new Set(folders)) {
    const names = await readdir(folder).catch(() => []);
    // "gcc" before "gcc-13", which is often the same.
    names.sort((a, b) => a.length - b.length);
    for (const name of names)
      if (program.test(name)) paths.push(join(folder, name));
  }
  const seen = new Set<string>();
  const distinct: string[] = [];
  for (const path of paths) {
    const known = await realpath(path).catch(() => undefined);
    // Several names of clang are one file, whose name makes the language.
    const key = `${known} ${isCpp(path)}`;
    if (!known || seen.has(key)) continue;
    seen.add(key);
    if (
      await access(path, constants.X_OK).then(
        () => true,
        () => false,
      )
    )
      distinct.push(path);
  }
  const described = await Promise.all(
    distinct.map(async (path) => ({
      path,
      about: describeCompiler(await ask(path, ["--version"])),
    })),
  );
  const found = new Map<string, Compiler>();
  for (const { path, about } of described) {
    if (!about) continue;
    const compiler = found.get(about.name) ?? { ...about };
    found.set(about.name, compiler);
    if (isCpp(path)) compiler.cpp ??= path;
    else compiler.c ??= path;
  }
  return [...found.values()];
}

/** For Windows, whose compilers need the DLLs beside them. */
export const withCompilerInPath = (
  env: Record<string, string | undefined>,
  compiler: string,
) => {
  const name = Object.keys(env).find((key) => /^path$/i.test(key)) ?? "PATH";
  return { ...env, [name]: dirname(compiler) + delimiter + (env[name] ?? "") };
};
