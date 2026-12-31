import { includeLine } from "../catalog.ts";
import { cHeader, cppFromC } from "../cppHeaders.ts";
import { declarationsIn } from "../editor/declarations.ts";
import { namesIn } from "../editor/names.ts";
import { isHeader, languageOf } from "../language.ts";
import type { Doc } from "../model.ts";
import { dirname, isInside, relativePath } from "../paths.ts";
import { includeFolders } from "../project/projectOptions.ts";
import { includesOf } from "../userLibraries/library.ts";

// Finds the header that a name needs: one of the project, of a library that
// comes with Clover Notebook, or of the standard library.

// The macros of the C library, and what the list for C++ leaves out.
const cNames: Record<string, string> = {
  "assert.h": "assert static_assert",
  "complex.h": "complex I",
  "ctype.h": "isascii",
  "errno.h": "errno EDOM EILSEQ ERANGE EINVAL ENOENT ENOMEM EINTR EAGAIN",
  "fenv.h": "FE_ALL_EXCEPT FE_DFL_ENV",
  "limits.h":
    "CHAR_BIT CHAR_MIN CHAR_MAX SCHAR_MIN SCHAR_MAX UCHAR_MAX SHRT_MIN SHRT_MAX USHRT_MAX INT_MIN INT_MAX UINT_MAX LONG_MIN LONG_MAX ULONG_MAX LLONG_MIN LLONG_MAX ULLONG_MAX MB_LEN_MAX BOOL_WIDTH",
  "math.h":
    "HUGE_VAL HUGE_VALF HUGE_VALL INFINITY NAN M_PI M_PI_2 M_E M_SQRT2 fpclassify isfinite isinf isnan isnormal signbit isgreater isless isunordered",
  "setjmp.h": "setjmp",
  "signal.h": "SIG_DFL SIG_ERR SIG_IGN",
  "stdalign.h": "alignas alignof",
  "stdarg.h": "va_start va_arg va_end va_copy",
  "stdbool.h": "bool true false",
  "stddef.h": "NULL offsetof unreachable",
  "stdint.h": "SIZE_MAX PTRDIFF_MAX PTRDIFF_MIN",
  "stdio.h":
    "EOF BUFSIZ FILENAME_MAX FOPEN_MAX L_tmpnam TMP_MAX SEEK_SET SEEK_CUR SEEK_END stdin stdout stderr getline getdelim dprintf fileno",
  "stdlib.h":
    "EXIT_SUCCESS EXIT_FAILURE RAND_MAX MB_CUR_MAX free_sized setenv unsetenv",
  "stdnoreturn.h": "noreturn",
  "string.h": "strdup strndup strnlen memccpy memset_explicit",
  "strings.h": "strcasecmp strncasecmp",
  "threads.h": "once_flag call_once ONCE_FLAG_INIT",
  "time.h":
    "CLOCKS_PER_SEC TIME_UTC gmtime_r localtime_r timegm nanosleep clock_gettime",
  "unistd.h":
    "sleep usleep read write close access unlink rmdir getcwd chdir lseek isatty getopt",
};
// Families of names that begin or end in the same way.
const families: [RegExp, string][] = [
  [/^(PRI|SCN)[diouxXbB]/, "inttypes.h"],
  [/^U?INT(_(FAST|LEAST))?\d+_(MAX|MIN|WIDTH|C)$|^U?INT(MAX|PTR)_/, "stdint.h"],
  [/^(FLT|DBL|LDBL|DECIMAL)_/, "float.h"],
  [/^FE_/, "fenv.h"],
  [/^LC_[A-Z]+$/, "locale.h"],
  [/^SIG[A-Z]+$/, "signal.h"],
  [/^(pthread_|PTHREAD_)/, "pthread.h"],
  [/^(thrd|mtx|cnd|tss)_/, "threads.h"],
  [/^(atomic_|memory_order|ATOMIC_)/, "stdatomic.h"],
  [/^stdc_/, "stdbit.h"],
  [/^ckd_/, "stdckdint.h"],
  // Libraries
  [/^(SDL_|SDLK_|Uint(8|16|32|64)$)/, "SDL3/SDL.h"],
  [/^(sqlite3|SQLITE_)/, "sqlite3.h"],
  [/^cJSON/, "cJSON.h"],
  [/^stbi_write_/, "stb_image_write.h"],
  [/^(stbir_|STBIR_)/, "stb_image_resize2.h"],
  [/^stbi_/, "stb_image.h"],
  [/^(ma_|MA_)/, "miniaudio.h"],
  [/^mu_|^MU_/, "microui.h"],
  [/^(kann|kad)_/, "kann.h"],
  [/^kiss_fftr/, "kiss_fftr.h"],
  [/^kiss_fft/, "kiss_fft.h"],
  [/^tsf_/, "tsf.h"],
  [/^tml_/, "tml.h"],
  [/^(TEST_|UNITY_|RUN_TEST$)/, "unity.h"],
  [/^stats_|^Stats$/, "stats.h"],
  [/^qrcodegen_/, "qrcodegen.h"],
  [/^(fnl[A-Z_]|FNL_)/, "FastNoiseLite.h"],
  [/^te_[a-z]/, "tinyexpr.h"],
  [/^(HASH_[A-Z]|UT_hash_handle$)/, "uthash.h"],
  [/^(LL|DL|CDL)_[A-Z]/, "utlist.h"],
  [/^(utarray_|UT_array$)/, "utarray.h"],
  [/^(mz_|MZ_|tdefl_|tinfl_)/, "miniz.h"],
  [/^crypto_[a-z]/, "monocypher.h"],
  [/^nsvg(Create|Delete)?Rasteriz/, "nanosvgrast.h"],
  [/^(nsvg|NSVG)/, "nanosvg.h"],
  [/^(utf8proc_|UTF8PROC_)/, "utf8proc.h"],
  [/^(mp_[a-z]|MP_[A-Z])/, "tommath.h"],
  [
    /^(cp(v[a-z]*|BB|Body|Shape|Space|Constraint|Arbiter|Moment|Float|Vect|(Circle|Segment|Poly|Box)Shape|\w+(Joint|Spring|Motor))[A-Z]?\w*|CP_[A-Z]\w+)$/,
    "chipmunk/chipmunk.h",
  ],
  [/^plot(_|$)/, "plot.h"],
  [/^show_picture$/, "picture.h"],
  [/^play_sound$/, "sound.h"],
  [
    /^(arr(put|push|pop|len|free|ins|del|last|setlen|setcap)|(sh|hm)(put|get|len|free|del|geti|gets)s?)$/,
    "stb_ds.h",
  ],
  [/^(Vector[234]|Matrix|Quaternion)[A-Z]\w+$/, "raymath.h"],
  [
    /^((Init|Close)(Window|AudioDevice)|WindowShouldClose|(Begin|End)[A-Z]\w+|ClearBackground|Draw[A-Z]\w+|(Load|Unload|Play|Stop|Update)(Texture|Image|Sound|Music|Font|Model|Shader|RenderTexture|Wave)\w*|Is(Key|Mouse|Gamepad|Gesture)[A-Z]\w+|Get(Mouse|Key|Char|Screen|Frame|FPS|Random)\w*|SetTargetFPS|MeasureText\w*|CheckCollision\w+|(KEY|MOUSE_BUTTON)_[A-Z]+|RAYWHITE|Vector[234]|Texture2D|Rectangle|Camera[23]D)$/,
    "raylib.h",
  ],
];

const ofC = new Map<string, string>();
for (const [header, names] of Object.entries(cNames))
  for (const name of names.split(" ")) if (name) ofC.set(name, header);
const ofCpp = new Map<string, string>();
let loading: Promise<void> | undefined;
/** Gets the lists of names, which are only needed once there are mistakes. */
export function loadHeaderNames() {
  return (loading ??= import("../editor/cppNames.generated.json", {
    with: { type: "json" },
  }).then(
    ({ default: names }) => {
      for (const [header, groups] of Object.entries(
        names as Record<string, Record<string, string>>,
      ))
        for (const name of Object.values(groups).join(" ").split(" ")) {
          if (!ofCpp.has(name)) ofCpp.set(name, header);
          const older = cHeader(header);
          if (older && !ofC.has(name)) ofC.set(name, older);
        }
    },
    // The other corrections still work.
    () => {
      loading = undefined;
    },
  ));
}

// The namespaces of the libraries for C++
const namespaces: Record<string, string> = {
  fmt: "fmt/format.h",
  nlohmann: "nlohmann/json.hpp",
  toml: "toml++/toml.hpp",
  magic_enum: "magic_enum/magic_enum.hpp",
  glm: "glm/glm.hpp",
  Eigen: "Eigen/Dense",
};

// Written without std:: often enough to be sure what they mean.
const wellKnown = /^(cout|cin|cerr|endl|string|vector)$/;
const inCpp = (header: string) => {
  const stem = header.replace(/\.h$/, "");
  return cppFromC.some(([name]) => name === stem) ? "c" + stem : header;
};

function ofLibrary(name: string, source: string, cpp: boolean) {
  const inStd = /^(::)?std::/.test(name);
  if (cpp) {
    const header = ofCpp.get(name.replace(/^(::)?std::/, ""));
    if (
      header &&
      (inStd ||
        cHeader(header) ||
        wellKnown.test(name) ||
        /\busing\s+namespace\s+std\s*;/.test(source))
    )
      return header;
  }
  if (inStd) return;
  if (cpp) {
    const [first] = name.replace(/^::/, "").split("::");
    if (Object.hasOwn(namespaces, first) && source.includes(first + "::"))
      return namespaces[first];
  }
  if (name.includes("::")) return;
  const header =
    ofC.get(name) ?? families.find(([pattern]) => pattern.test(name))?.[1];
  return header && cpp ? inCpp(header) : header;
}

// How a file includes a header of the project: from a folder that the project
// lists if it is in one, like the others there, or else from the file itself.
function pathTo(header: string, file: string, folders: string[]) {
  const near = relativePath(dirname(file), header);
  if (!near.startsWith("../")) return near;
  const folder = [...folders, "include"]
    .filter((folder) => folder && isInside(header, folder))
    .sort((a, b) => b.length - a.length)[0];
  return folder ? header.slice(folder.length + 1) : near;
}

const ownNames = new WeakMap<Doc, Set<string>>();
function namesOf(header: Doc, files: Doc[]) {
  let names = ownNames.get(header);
  if (!names) {
    const cpp = languageOf(header, files) === "c++";
    names = new Set([
      ...namesIn(header.source, cpp).map(({ name }) => name),
      // Also functions that it only declares.
      ...declarationsIn(header.source, cpp)
        .filter(({ scope, owner }) => !scope && !owner)
        .map(({ name }) => name),
    ]);
    ownNames.set(header, names);
  }
  return names;
}

/**
 * The line that includes what `name` needs, such as `#include <math.h>`.
 * `source` is the text that uses it: the file, or a cell of the notebook.
 */
export function includeFor(
  name: string,
  file: Doc,
  files: Doc[],
  source: string,
): string | undefined {
  if (!/^(::)?std::/.test(name))
    for (const header of files)
      if (
        header !== file &&
        isHeader(header.name) &&
        header.source.includes(name.split("::").at(-1)!) &&
        namesOf(header, files).has(name)
      )
        return `#include "${pathTo(header.name, file.name, includeFolders(files, file.name))}"`;
  const header = ofLibrary(name, source, languageOf(file, files) === "c++");
  // It is there already, so something else is wrong.
  if (!header || includesOf(source).some((known) => known.name === header))
    return;
  return includeLine(header);
}
