import assert from "node:assert/strict";
import test from "node:test";
// @ts-expect-error The package has no types for this part.
import { createToolchain } from "@live-codes/clang-wasm/toolchain";
import { diagnostics } from "../src/notebook.ts";
import { supportAllNames } from "../src/runtime/fileNames.ts";
import { supportParentPaths } from "../src/runtime/parentPaths.ts";

const { runtime, captureCompilerOutput } = await createToolchain();
await runtime.ready;
supportAllNames(runtime);
supportParentPaths(runtime.memfs);

const names = ["wavé", "über_größe", "波", "волна", "🌊 wave", "plain"];

for (const name of names)
  test(`Clang finds ${name}.h in a folder with such a name`, async () => {
    const files: Record<string, string> = {
      [`${name}.h`]: "#define BESIDE 1\n",
      [`${name}/${name}.h`]: '#include "../shared.h"\n#define INSIDE 2\n',
      "shared.h": "#define SHARED 3\n",
      [`include ${name}/listed.h`]: "#define LISTED 4\nint odd(void) { }\n",
    };
    const code = `#include "${name}.h"
#include "${name}/${name}.h"
#include <listed.h>
_Static_assert(BESIDE + INSIDE + SHARED + LISTED == 10, "");
const char *file = __FILE__;
int main(void) { return undefined_name; }
`;
    const { raw } = await captureCompilerOutput(() =>
      runtime.compileArtifact(code, {
        language: "C",
        fileName: `${name}.c`,
        workspaceFiles: Object.entries(files).map(([path, content]) => ({
          path,
          content,
        })),
        compileArgs: ["-I.", `-Iinclude ${name}`, "-Wall"],
      }),
    );
    // The messages name the files as they are, so that a click opens them.
    assert.deepEqual(
      diagnostics(raw).problems.map(({ file, line }) => `${file}:${line}`),
      [`include ${name}/listed.h:2`, `${name}.c:6`],
    );
  });

test("a program of files with such names is linked", async () => {
  const result = await runtime.compileArtifact(
    '#include "wavé.h"\nint main(void) { return wave(); }\n',
    {
      language: "C",
      fileName: "émission.c",
      workspaceFiles: [
        { path: "wavé.h", content: "int wave(void);\n" },
        { path: "wavé.c", content: "int wave(void) { return 0; }\n" },
      ],
    },
  );
  assert.ok(result);
});
