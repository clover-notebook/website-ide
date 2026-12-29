// Puts together the extensions for other editors, from a finished build of
// Clover Notebook in dist/. docs/editors.md says how to try and publish them.
import { cpSync, existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { build } from "vite";
import { copyOwnSources } from "../editors/cells/files.ts";

const root = join(import.meta.dirname, "..");
const page = join(root, "dist");
if (!existsSync(join(page, "index.html")))
  throw Error("Run npm run build first.");

async function vscode() {
  const from = join(root, "editors/vscode");
  const to = join(from, "dist");
  rmSync(to, { recursive: true, force: true });
  // Each on its own, so that all of a worker is in one file.
  const inNode = {
    extension: "src/extension.ts",
    compiler: "src/builtIn/compiler.ts",
    run: "src/builtIn/run.ts",
  };
  for (const [name, entry] of Object.entries(inNode))
    await build({
      configFile: false,
      logLevel: "warn",
      root: from,
      ssr: { noExternal: true },
      build: {
        ssr: entry,
        target: "node22",
        outDir: to,
        emptyOutDir: false,
        rolldownOptions: {
          external: ["vscode"],
          output: {
            format: "cjs",
            entryFileNames: name + ".js",
            codeSplitting: false,
          },
        },
      },
    });
  await build({
    configFile: false,
    logLevel: "warn",
    root: from,
    build: {
      lib: {
        entry: "src/renderer/index.ts",
        formats: ["es"],
        fileName: () => "renderer.js",
      },
      outDir: to,
      emptyOutDir: false,
    },
  });
  cpSync(join(page, "toolchain"), join(to, "toolchain"), { recursive: true });
  copyOwnSources(join(to, "own"));
  for (const file of ["package.json", "README.md", "CHANGELOG.md"])
    cpSync(join(from, file), join(to, file));
  cpSync(join(root, "LICENSE"), join(to, "LICENSE"));
  cpSync(join(root, "public/icons/app-512.png"), join(to, "icon.png"));
}

// Gradle builds the plugin itself, because it needs parts of CLion.
function clion() {
  const to = join(root, "editors/clion/own");
  rmSync(to, { recursive: true, force: true });
  copyOwnSources(to);
}

await vscode();
clion();
