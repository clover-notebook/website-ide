// Puts together what comes with an extension.
import { cpSync, mkdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

/** What a compiler of the user's computer needs of ours. */
export function copyOwnSources(to: string) {
  const libraries = join(import.meta.dirname, "../../libraries");
  const include = join(to, "include");
  mkdirSync(include, { recursive: true });
  for (const header of [
    "clover/plot/plot.h",
    "clover/picture/picture.h",
    "clover/sound/sound.h",
    "clover/stats/stats.h",
    "stb/stb_ds.h",
    "cjson/cJSON.h",
    "raymath/raymath.h",
  ])
    cpSync(join(libraries, header), join(include, basename(header)));
  for (const file of ["clover_cells.c", "clover_clocks.c", "clover_clocks.h"])
    cpSync(join(import.meta.dirname, file), join(to, file));
  cpSync(join(libraries, "cjson/cJSON.c"), join(to, "cJSON.c"));
  writeFileSync(
    join(to, "stb_ds.c"),
    '#define STB_DS_IMPLEMENTATION\n#include "stb_ds.h"\n',
  );
}
