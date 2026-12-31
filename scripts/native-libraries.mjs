// Libraries too large to compile on every Run. Each one is compiled here once
// with the packaged Clang, then linked into programs that include its headers.
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { availableParallelism } from "node:os";
import { isMainThread, parentPort, Worker } from "node:worker_threads";
import { createToolchain } from "@live-codes/clang-wasm/toolchain";
import { strFromU8, unzipSync, zipSync } from "fflate";
import { libraryFile, prepareSources } from "./libraries.mjs";

const read = (path) => readFileSync(path, "utf8");

// Single-file libraries hold their implementation below their declarations.
// Programs get the declarations only: the implementation is already compiled,
// so the usual "#define X_IMPLEMENTATION" stays allowed and costs nothing.
function declarations(path, implementation, internal) {
  const source = read(libraryFile(path));
  const start = source.search(
    new RegExp(`^#if.*\\b${implementation}\\b.*\\n`, "m"),
  );
  if (start < 0) throw Error(`No implementation found in ${path}.`);
  const kept = source.slice(0, start);
  const open =
    kept.match(/^[ \t]*#[ \t]*if/gm).length -
    (kept.match(/^[ \t]*#[ \t]*endif/gm)?.length ?? 0);
  return (
    // A private copy per file cannot be linked, so ignore that request.
    (internal ? `#undef ${internal}\n` : "") + kept + "#endif\n".repeat(open)
  );
}
const implement = (macros, header) =>
  macros.map((macro) => `#define ${macro}\n`).join("") +
  `#include "${header}"\n`;

// Some headers were only written for C. Every library here is compiled as C, so
// C++ programs have to declare its functions as such.
function cLinkage(source) {
  const lines = source.split("\n");
  const start =
    lines.findLastIndex((line) => /^\s*#\s*include\b/.test(line)) + 1 ||
    lines.findIndex((line) => /^\s*#\s*define\b/.test(line)) + 1;
  const end = lines.findLastIndex((line) => /^\s*#\s*endif\b/.test(line));
  lines.splice(end, 0, "#ifdef __cplusplus", "}", "#endif");
  lines.splice(start, 0, "#ifdef __cplusplus", 'extern "C" {', "#endif");
  return lines.join("\n");
}

// Libraries with many small files are one ZIP file each: their files, by path.
const packed = new Map();
function filesIn(path) {
  if (!packed.has(path))
    packed.set(
      path,
      Object.entries(unzipSync(readFileSync(libraryFile(path)))).map(
        ([name, bytes]) => [name, strFromU8(bytes)],
      ),
    );
  return packed.get(path);
}
// The headers of a folder there, as programs include them.
const headersIn = (path, folder, skip = /^$/) =>
  Object.fromEntries(
    filesIn(path)
      .filter(
        ([name]) =>
          name.startsWith(folder) &&
          /(\.(h|hpp|inl|inc)|\/\w+)$/.test(name) &&
          !skip.test(name),
      )
      .map(([name, text]) => [name.slice(folder.length), text]),
  );
// Several headers from one folder of the repository
const headersFrom = (folder, names, prefix = "") =>
  Object.fromEntries(
    names
      .split(" ")
      .map((name) => [prefix + name, read(libraryFile(`${folder}/${name}`))]),
  );

// Programs must see the same options as the compiled library.
const audioOptions = `#define MA_NO_DEVICE_IO
#define MA_NO_THREADING
#undef MA_API
`;
const unityOptions = `#ifndef UNITY_EXCLUDE_SETJMP_H
#define UNITY_EXCLUDE_SETJMP_H
#endif
#ifndef UNITY_SUPPORT_64
#define UNITY_SUPPORT_64
#endif
#ifndef UNITY_INCLUDE_DOUBLE
#define UNITY_INCLUDE_DOUBLE
#endif
`;

// language: "c++" if only C++ programs can use it. It then has no objects.
// headers: what programs can include.
// objects: C files to compile. They can use the headers and the sources.
// files: more that these need, by path, for a library that is a ZIP file.
// notice: the license text shown with the site's other notices.
export const nativeLibraries = [
  ...["image", "image_write", "image_resize"].map((name) => {
    const file = name === "image_resize" ? "stb_image_resize2" : "stb_" + name;
    const macro = "STB_" + name.toUpperCase();
    return {
      id: "stb_" + name,
      headers: () => ({
        [file + ".h"]: declarations(
          `stb/${file}.h`,
          macro + "_IMPLEMENTATION",
          macro + "_STATIC",
        ),
      }),
      objects: () => ({
        [file + ".c"]: implement([macro + "_IMPLEMENTATION"], file + ".h"),
      }),
      sources: [libraryFile(`stb/${file}.h`)],
      notice: () => {
        const source = read(libraryFile(`stb/${file}.h`));
        return source.slice(source.lastIndexOf("ALTERNATIVE A"));
      },
    };
  }),
  {
    id: "sqlite",
    headers: () => ({ "sqlite3.h": read(libraryFile("sqlite/sqlite3.h")) }),
    objects: () => ({
      "sqlite.c": implement(
        [
          "SQLITE_THREADSAFE 0",
          "SQLITE_DEFAULT_MEMSTATUS 0",
          "SQLITE_ENABLE_FTS5",
          "SQLITE_ENABLE_MATH_FUNCTIONS",
          // A browser has neither shared memory nor loadable libraries.
          "SQLITE_OMIT_WAL",
          "SQLITE_OMIT_LOAD_EXTENSION",
        ],
        "sqlite3.c",
      ),
    }),
    sources: [libraryFile("sqlite/sqlite3.c"), libraryFile("sqlite/sqlite3.h")],
    // Speed matters less than the size of the program and of its build.
    optimization: "s",
    notice: () => "SQLite is in the public domain: sqlite.org/copyright.html",
  },
  {
    id: "miniaudio",
    headers: () => ({
      "miniaudio.h":
        audioOptions +
        declarations("miniaudio/miniaudio.h", "MINIAUDIO_IMPLEMENTATION"),
    }),
    objects: () => ({
      "miniaudio.c":
        audioOptions + implement(["MINIAUDIO_IMPLEMENTATION"], "miniaudio.h"),
    }),
    sources: [libraryFile("miniaudio/miniaudio.h")],
    notice: () => {
      const source = read(libraryFile("miniaudio/miniaudio.h"));
      return source.slice(source.lastIndexOf("ALTERNATIVE 1"));
    },
  },
  {
    id: "tinysoundfont",
    headers: () => ({
      "tsf.h": declarations(
        "tinysoundfont/tsf.h",
        "TSF_IMPLEMENTATION",
        "TSF_STATIC",
      ),
      "soundfont.h": read(libraryFile("clover/soundfont/soundfont.h")),
    }),
    objects: () => ({
      "tsf.c": implement(["TSF_IMPLEMENTATION"], "tsf.h"),
      "soundfont.c": read(libraryFile("clover/soundfont/soundfont.c")),
    }),
    sources: [libraryFile("tinysoundfont/tsf.h")],
    notice: () =>
      read(libraryFile("tinysoundfont/tsf.h")).split("*/")[0] + "*/",
  },
  {
    id: "tinymidiloader",
    headers: () => ({
      "tml.h": declarations(
        "tinysoundfont/tml.h",
        "TML_IMPLEMENTATION",
        "TML_STATIC",
      ),
    }),
    objects: () => ({ "tml.c": implement(["TML_IMPLEMENTATION"], "tml.h") }),
    sources: [libraryFile("tinysoundfont/tml.h")],
    notice: () =>
      read(libraryFile("tinysoundfont/tml.h")).split("*/")[0] + "*/",
  },
  {
    id: "kann",
    headers: () => ({
      "kann.h": read(libraryFile("kann/kann.h")),
      // It removes the word "inline" for old C, which the C++ library needs.
      "kautodiff.h": read(libraryFile("kann/kautodiff.h")).replace(
        "#ifdef __STRICT_ANSI__",
        "#if defined(__STRICT_ANSI__) && !defined(__cplusplus)",
      ),
    }),
    objects: () => ({
      "kann.c": read(libraryFile("kann/kann.c")),
      "kautodiff.c": read(libraryFile("kann/kautodiff.c")),
    }),
    sources: [libraryFile("kann/kann.h"), libraryFile("kann/kautodiff.h")],
    notice: () => read(libraryFile("kann/LICENSE.txt")),
  },
  {
    id: "kissfft",
    headers: () => ({
      "kiss_fft.h": read(libraryFile("kissfft/kiss_fft.h")),
      "kiss_fftr.h": read(libraryFile("kissfft/kiss_fftr.h")),
    }),
    objects: () => ({
      "kiss_fft.c": read(libraryFile("kissfft/kiss_fft.c")),
      "kiss_fftr.c": read(libraryFile("kissfft/kiss_fftr.c")),
    }),
    sources: [
      libraryFile("kissfft/kiss_fft.h"),
      libraryFile("kissfft/kiss_fftr.h"),
      libraryFile("kissfft/_kiss_fft_guts.h"),
      libraryFile("kissfft/kiss_fft_log.h"),
    ],
    notice: () =>
      read(libraryFile("kissfft/COPYING")) +
      read(libraryFile("kissfft/LICENSE.txt")),
  },
  {
    id: "microui",
    headers: () => ({
      "microui.h": cLinkage(read(libraryFile("microui/microui.h"))),
      "microui_raylib.h": read(
        libraryFile("clover/microui_raylib/microui_raylib.h"),
      ),
    }),
    objects: () => ({ "microui.c": read(libraryFile("microui/microui.c")) }),
    sources: [libraryFile("microui/microui.h")],
    notice: () => read(libraryFile("microui/microui.c")).split("*/")[0] + "*/",
  },
  {
    id: "unity",
    headers: () => ({
      "unity.h": unityOptions + read(libraryFile("unity/unity.h")),
      "unity_internals.h":
        unityOptions + read(libraryFile("unity/unity_internals.h")),
    }),
    objects: () => ({
      "unity.c": unityOptions + read(libraryFile("unity/unity.c")),
    }),
    sources: [
      libraryFile("unity/unity.h"),
      libraryFile("unity/unity_internals.h"),
    ],
    notice: () => read(libraryFile("unity/LICENSE.txt")),
  },
  {
    id: "qrcodegen",
    headers: () => headersFrom("qrcodegen", "qrcodegen.h"),
    objects: () => headersFrom("qrcodegen", "qrcodegen.c"),
    sources: [],
    notice: () =>
      read(libraryFile("qrcodegen/qrcodegen.h")).split("*/")[0] + "*/",
  },
  {
    id: "fastnoiselite",
    headers: () => ({
      // The implementation is inside of extern "C", whose end comes after it.
      "FastNoiseLite.h": declarations(
        "fastnoiselite/FastNoiseLite.h",
        "FNL_IMPL",
      ).replace(/#endif\n$/, "#ifdef __cplusplus\n}\n#endif\n#endif\n"),
    }),
    objects: () => ({
      "fastnoiselite.c": implement(["FNL_IMPL"], "FastNoiseLite.h"),
    }),
    sources: [libraryFile("fastnoiselite/FastNoiseLite.h")],
    notice: () => read(libraryFile("fastnoiselite/LICENSE")),
  },
  {
    id: "tinyexpr",
    headers: () => headersFrom("tinyexpr", "tinyexpr.h"),
    objects: () => headersFrom("tinyexpr", "tinyexpr.c"),
    sources: [],
    notice: () => read(libraryFile("tinyexpr/LICENSE")),
  },
  {
    id: "uthash",
    headers: () =>
      headersFrom(
        "uthash",
        "uthash.h utlist.h utarray.h utstring.h utringbuffer.h utstack.h",
      ),
    objects: () => ({}),
    sources: [],
    notice: () => read(libraryFile("uthash/LICENSE")),
  },
  {
    id: "miniz",
    headers: () => ({
      ...headersFrom(
        "miniz",
        "miniz.h miniz_common.h miniz_tdef.h miniz_tinfl.h miniz_zip.h",
      ),
      // Its own build makes this file, for shared libraries.
      "miniz_export.h": "#pragma once\n#define MINIZ_EXPORT\n",
    }),
    objects: () =>
      headersFrom("miniz", "miniz.c miniz_tdef.c miniz_tinfl.c miniz_zip.c"),
    sources: [],
    notice: () => read(libraryFile("miniz/LICENSE")),
  },
  {
    id: "monocypher",
    headers: () => headersFrom("monocypher", "monocypher.h"),
    objects: () => headersFrom("monocypher", "monocypher.c"),
    sources: [],
    notice: () => read(libraryFile("monocypher/LICENCE.md")),
  },
  {
    id: "nanosvg",
    headers: () => ({
      "nanosvg.h": declarations("nanosvg/nanosvg.h", "NANOSVG_IMPLEMENTATION"),
      "nanosvgrast.h": declarations(
        "nanosvg/nanosvgrast.h",
        "NANOSVGRAST_IMPLEMENTATION",
      ),
    }),
    objects: () => ({
      "nanosvg.c": implement(
        ["NANOSVG_ALL_COLOR_KEYWORDS", "NANOSVG_IMPLEMENTATION"],
        "nanosvg.h",
      ),
      "nanosvgrast.c":
        '#include "nanosvg.h"\n' +
        implement(["NANOSVGRAST_IMPLEMENTATION"], "nanosvgrast.h"),
    }),
    sources: [
      libraryFile("nanosvg/nanosvg.h"),
      libraryFile("nanosvg/nanosvgrast.h"),
    ],
    notice: () => read(libraryFile("nanosvg/LICENSE.txt")),
  },
  {
    id: "utf8proc",
    headers: () => ({
      "utf8proc.h":
        "#undef UTF8PROC_STATIC\n#define UTF8PROC_STATIC\n" +
        read(libraryFile("utf8proc/utf8proc.h")),
    }),
    objects: () => headersFrom("utf8proc", "utf8proc.c"),
    sources: [libraryFile("utf8proc/utf8proc_data.c")],
    notice: () => read(libraryFile("utf8proc/LICENSE.md")),
  },
  {
    id: "libtommath",
    headers: () => ({
      "tommath.h": headersIn("libtommath/libtommath.zip", "")["tommath.h"],
    }),
    // Its files are made to be one, which is much quicker to compile. Random
    // numbers come from the browser, because there is no /dev/urandom.
    objects: () => ({
      "libtommath.c": `#define __STDC_IEC_559__ 1
#include "tommath_private.h"
#include <unistd.h>
mp_err s_mp_rand_platform(void *to, size_t size) {
  for (size_t done = 0, part; done < size; done += part) {
    part = size - done < 256 ? size - done : 256;
    if (getentropy((char *)to + done, part)) return MP_ERR;
  }
  return MP_OKAY;
}
${filesIn("libtommath/libtommath.zip")
  .filter(([name]) => /(?<!rand_platform)\.c$/.test(name))
  .map(([name]) => `#include "${name}"\n`)
  .sort()
  .join("")}`,
    }),
    files: () => Object.fromEntries(filesIn("libtommath/libtommath.zip")),
    sources: [],
    notice: () => read(libraryFile("libtommath/LICENSE")),
  },
  {
    id: "chipmunk",
    // cpHastySpace shares the work between threads of the system.
    headers: () => {
      const { "chipmunk/cpHastySpace.h": _, ...headers } = headersIn(
        "chipmunk/chipmunk.zip",
        "include/",
      );
      return headers;
    },
    objects: () =>
      Object.fromEntries(
        filesIn("chipmunk/chipmunk.zip")
          .filter(([name]) => /^src\/.*(?<!cpHastySpace)\.c$/.test(name))
          .map(([name, text]) => [
            fileName(name),
            // Without it, every mistake of a program would be a message twice.
            "#define NDEBUG\n" + text,
          ]),
      ),
    files: () => headersIn("chipmunk/chipmunk.zip", "src/"),
    sources: [],
    notice: () => read(libraryFile("chipmunk/LICENSE.txt")),
  },
  {
    id: "json",
    language: "c++",
    headers: () => headersFrom("json", "json.hpp json_fwd.hpp", "nlohmann/"),
    notice: () => read(libraryFile("json/LICENSE.MIT")),
  },
  {
    id: "fmt",
    language: "c++",
    headers: () => {
      const headers = headersFrom(
        "fmt",
        "args.h base.h chrono.h color.h compile.h core.h format-inl.h format.h os.h ostream.h printf.h ranges.h std.h xchar.h",
        "fmt/",
      );
      headers["fmt/base.h"] =
        "#ifndef FMT_HEADER_ONLY\n#define FMT_HEADER_ONLY\n#endif\n" +
        headers["fmt/base.h"];
      return headers;
    },
    notice: () => read(libraryFile("fmt/LICENSE")),
  },
  {
    id: "toml",
    language: "c++",
    headers: () => headersFrom("tomlplusplus", "toml.hpp", "toml++/"),
    notice: () => read(libraryFile("tomlplusplus/LICENSE")),
  },
  {
    id: "magic_enum",
    language: "c++",
    headers: () =>
      headersFrom(
        "magic_enum",
        ["", "_all", "_containers", "_flags", "_format", "_fuse"]
          .concat(["_iostream", "_switch", "_utility", "_bitwise"])
          .map((part) => `magic_enum${part}.hpp`)
          .join(" "),
        "magic_enum/",
      ),
    notice: () => read(libraryFile("magic_enum/LICENSE")),
  },
  {
    id: "glm",
    language: "c++",
    headers: () => headersIn("glm/glm.zip", ""),
    notice: () => read(libraryFile("glm/copying.txt")),
  },
  {
    id: "eigen",
    language: "c++",
    headers: () => {
      const headers = headersIn(
        "eigen/eigen.zip",
        "",
        // Code for one kind of processor, and for libraries that aren't here
        /\/arch\/(?!Default|GPU)|\w(MKL|LAPACKE|BLAS|Support)\b/,
      );
      // The compiler package imitates SSE, but not exactly. See baseArgs.
      headers["Eigen/Core"] =
        "#ifndef EIGEN_DONT_VECTORIZE\n#define EIGEN_DONT_VECTORIZE\n#endif\n" +
        headers["Eigen/Core"];
      return headers;
    },
    notice: () =>
      ["README", "MPL2", "BSD", "MINPACK", "APACHE"]
        .map((name) => read(libraryFile("eigen/COPYING." + name)))
        .join("\n"),
  },
  {
    id: "doctest",
    language: "c++",
    headers: () => ({
      "doctest/doctest.h":
        "#ifndef DOCTEST_CONFIG_NO_POSIX_SIGNALS\n#define DOCTEST_CONFIG_NO_POSIX_SIGNALS\n#endif\n" +
        // It expects no exceptions here, which our C++ library has.
        read(libraryFile("doctest/doctest.h")).replace(
          " || defined(__wasi__)",
          "",
        ),
    }),
    notice: () => read(libraryFile("doctest/LICENSE.txt")),
  },
];

const fileName = (path) => path.slice(path.lastIndexOf("/") + 1);
const baseArgs = (library) => [
  "-fgnuc-version=4.2.1",
  "-DCLOVER_NOTEBOOK",
  "-std=gnu17",
  "-O" + (library.optimization ?? "2"),
  "-w",
  // The compiler package imitates SSE and AVX, but not exactly: it puts stripes
  // in pictures enlarged by stb_image_resize2. Without them, libraries use
  // plain C or WebAssembly's own SIMD.
  ..."SSE SSE2 SSE3 SSSE3 SSE4_1 SSE4_2 AVX AVX2"
    .split(" ")
    .map((name) => `-U__${name}__`),
  // Unused functions can then be left out of the finished program.
  "-fvisibility=hidden",
];

// Programs do not get warnings about code that is not theirs.
const forPrograms = (header) => "#pragma GCC system_header\n" + header;

// Everything the result depends on, so an unchanged library is built once.
function fingerprint(library) {
  const { version } = JSON.parse(
    read("node_modules/@live-codes/clang-wasm/package.json"),
  );
  const hash = createHash("sha256").update(
    JSON.stringify([
      version,
      forPrograms(""),
      baseArgs(library),
      library.headers(),
      library.objects?.(),
      library.files?.(),
    ]),
  );
  for (const path of library.sources ?? []) hash.update(readFileSync(path));
  return hash.digest("hex");
}

async function compile(library) {
  const toolchain = await createToolchain();
  try {
    const { runtime } = toolchain;
    const encoder = new TextEncoder();
    const files = {};
    for (const [name, content] of Object.entries(library.headers()))
      files[name] = encoder.encode(forPrograms(content));
    // The complete files replace the headers that only keep declarations.
    const workspaceFiles = Object.entries({
      ...library.headers(),
      ...library.files?.(),
      ...Object.fromEntries(
        (library.sources ?? []).map((path) => [fileName(path), read(path)]),
      ),
    }).map(([path, content]) => ({ path, content }));
    for (const [name, code] of Object.entries(library.objects?.() ?? {})) {
      const object = name.replace(/\.c$/, ".o");
      const { error, raw } = await toolchain.captureCompilerOutput(() =>
        runtime.compile({
          language: "C",
          input: name,
          obj: object,
          code,
          workspaceFiles,
          compileArgs: ["-I.", ...baseArgs(library)],
        }),
      );
      if (error)
        throw Error(`${library.id} does not compile.\n${raw}`, {
          cause: error,
        });
      files[object] = runtime.memfs.getFileContents(object).slice();
    }
    // A fixed date gives identical builds identical checksums.
    return zipSync(files, { level: 9, mtime: "2000-01-01" });
  } finally {
    toolchain.dispose();
  }
}

if (!isMainThread && parentPort)
  parentPort.on("message", async (id) => {
    const library = nativeLibraries.find((entry) => entry.id === id);
    parentPort.postMessage(await compile(library));
  });

const cache = ".cache/libraries/";
async function built(library) {
  const cached = cache + fingerprint(library) + ".zip";
  try {
    return readFileSync(cached);
  } catch {
    console.log(`Compiling ${library.id}…`);
  }
  const worker = new Worker(new URL(import.meta.url));
  try {
    const zip = await new Promise((resolve, reject) => {
      worker.once("message", resolve);
      worker.once("error", reject);
      worker.postMessage(library.id);
    });
    mkdirSync(cache, { recursive: true });
    writeFileSync(cached, zip);
    return zip;
  } finally {
    await worker.terminate();
  }
}

// Writes one ZIP per library into `folder` and returns their manifest.
export async function prepareLibraries(folder) {
  await prepareSources();
  mkdirSync(folder + "lib", { recursive: true });
  const waiting = [...nativeLibraries];
  const manifest = {};
  // Each compiler needs about 500 MB, so do not start one per processor.
  const lanes = Math.min(4, availableParallelism());
  await Promise.all(
    Array.from({ length: lanes }, async () => {
      for (let library; (library = waiting.shift());) {
        const zip = await built(library);
        const file = `lib/${library.id}.zip`;
        writeFileSync(folder + file, zip);
        manifest[library.id] = {
          file,
          headers: Object.keys(library.headers()),
          bytes: zip.length,
          hash: createHash("sha256").update(zip).digest("hex"),
        };
      }
    }),
  );
  return Object.fromEntries(
    nativeLibraries.map(({ id }) => [id, manifest[id]]),
  );
}
