# Notebooks in other editors

The notebooks of Clover Notebook (`.ccnb` and `.cppcnb`) also open in other editors. There they are a part of that editor: its own cells, buttons, colors, settings and compilers, with nothing of our interface. What is the same everywhere is how cells run, what they show, and the file.

| Editor                | Where                                  | Compilers                                  |
| --------------------- | -------------------------------------- | ------------------------------------------ |
| VS Code and relatives | [`editors/vscode/`](../editors/vscode) | GCC and Clang, or the one of the website   |
| CLion                 | [`editors/clion/`](../editors/clion)   | GCC and Clang from the toolchains of CLion |

[`editors/cells/`](../editors/cells) has what every one of them needs to run cells with an installed compiler. Its [README](../editors/cells/README.md) describes the messages between a program and the editor. Start there for a new editor.

Two rules:

- **Nothing runs because a file was opened.** In a folder or project that the user doesn't trust, nothing runs at all, also no compiler for suggestions.
- **No advertising.** The name of the extension is enough.

## VS Code

It uses the notebook of VS Code itself.

| File                             | Responsibility                                                             |
| -------------------------------- | -------------------------------------------------------------------------- |
| `extension.ts`                   | Starts everything, and has the commands                                    |
| `format.ts`                      | Reads and writes files, with the functions of the website                  |
| `kernels.ts`                     | The compilers to choose from, at the top right of a notebook               |
| `runner.ts`                      | Runs cells in order, keeps the session and writes outputs                  |
| `engine.ts`                      | What the runner expects from a compiler                                    |
| `installedEngine.ts`             | GCC and Clang, with `editors/cells/`                                       |
| `builtInEngine.ts`, `builtIn/`   | The compiler of the website, in workers of Node                            |
| `project.ts`                     | The project's files that the built-in compiler gets                        |
| `settings.ts`                    | The settings, which `package.json` lists                                   |
| `mistakes.ts`, `liveMistakes.ts` | Mistakes under the code, after a run and while typing                      |
| `typing.ts`                      | Suggestions, parameters and hover. The built-in Clang answers for all.     |
| `renderer/`                      | Charts, sounds and the window of raylib and SDL programs, below a cell     |
| `graphics.ts`                    | Brings pictures to that window, and keys and the mouse back to the program |

The built-in compiler needs `dist/toolchain/`, so build the website first.

### Try it

```sh
npm run build
npm run editors
code --extensionDevelopmentPath="$PWD/editors/vscode/dist" some-folder
```

`tests/installed-compilers.test.ts` runs notebooks with each compiler of the computer, and GitHub does it on Windows and macOS too. Nothing opens VS Code itself, so try a change there.

### Make a version

1. Set `version` in `editors/vscode/package.json` and describe the changes in its `CHANGELOG.md`.
2. After `npm run build` and `npm run editors`, make the file that people install:

```sh
cd editors/vscode/dist
npx @vscode/vsce@4.1.1 package --no-dependencies
```

GitHub does the same for every version of `main` and keeps the file for two weeks, on the page of its run. In VS Code, **Extensions**, **…**, **Install from VSIX** installs it. Publishing one is Celeste's decision.

The same file goes to two places: the Marketplace of Microsoft, only for VS Code, and [Open VSX](https://open-vsx.org), for VSCodium, Cursor and others. Cursor stays on an older VS Code for a long time, so raise `engines.vscode` only when something needs it.

## CLion

CLion has no notebooks that a plugin could use, so the plugin has its own, made of the editors, buttons and colors of CLion. It is in Java, and works in CLion 2026.3 and later.

| File                                                      | Responsibility                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------ |
| `Notebook.java`, `Json.java`                              | Reads and writes files, as `src/model.ts` does                     |
| `Plan.java`                                               | Makes a program of the cells, as `src/notebook.ts` does            |
| `Compiler.java`, `Builder.java`                           | The compiler of the toolchain, its options, and building           |
| `Session.java`, `ProgramRun.java`                         | Runs cells in order, and one program with its messages             |
| `NotebookEditor.java`, `CellView.java`, `OutputView.java` | The notebook, a cell, and what it shows                            |
| `Charts.java`, `ChartView.java`, `Media.java`             | Charts, pictures and sounds                                        |
| `NotebookActions.java`, `NotebookSettings.java`           | Buttons, shortcuts and settings                                    |
| `CellLanguage.java`, `CellTyped.java`                     | The language of a cell: colors, comments, brackets and indentation |
| `Clangd.java`, `Typing.java`, `CellCompletion.java`, …    | Suggestions, parameters and hover, from the clangd inside CLion    |
| `LiveMistakes.java`, `Draft.java`                         | Mistakes while typing, from the compiler of the toolchain          |

`Plan.java` and `ChartView.java` repeat in Java what `src/notebook.ts` and `chart.js` of [clover-libraries](https://github.com/clover-notebook/clover-libraries) do. Change both together.

Some traps:

- **Cells must not be in the C++ language of CLion.** Its engine then takes over every key, and knows nothing about our cells.
- clangd suggests almost nothing before it has read all headers once, so the plugin asks it about something else first. It also lacks headers such as `stddef.h`, which come from the compiler.

### Try it

You need Java 25. Gradle downloads itself and, the first time, CLion (2 GB). With `-PclionPath=…` it uses an installed one instead.

```sh
npm run editors        # needs a finished npm run build
cd editors/clion
./gradlew test         # opens notebooks in a window
./gradlew runIde       # opens a CLion with the plugin, which asks for a license
./gradlew buildPlugin  # makes the ZIP in build/distributions/
```

Without a screen, start the tests with `xvfb-run`. `-Ppictures=some-folder` makes them keep pictures. They use the parts of CLion, but not its whole window.

### Make a version

1. Set `version` in `build.gradle.kts` and describe the changes in `change-notes` in `plugin.xml`.
2. `./gradlew buildPlugin verifyPlugin` makes the ZIP and runs the checks of the JetBrains Marketplace.

GitHub does the same when something of the plugin changes, and keeps the ZIP for two weeks on the page of its run. In CLion, **Settings**, **Plugins**, the gear, **Install Plugin from Disk** installs it. Publishing one is Celeste's decision.
