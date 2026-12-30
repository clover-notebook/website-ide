# Notebooks in other editors

The notebooks of Clover Notebook (`.ccnb` and `.cppcnb`) also open in other editors. There they are a part of that editor: its own cells, buttons, colors, settings and compilers, with nothing of our interface. What is the same everywhere is how cells run, what they show, and the file.

| Editor                | Where                                          | Compilers                                  |
| --------------------- | ---------------------------------------------- | ------------------------------------------ |
| VS Code and relatives | [`editors/vscode/`](../editors/vscode)         | GCC and Clang, or the one of the website   |
| CLion                 | [`editors/clion/`](../editors/clion)           | GCC and Clang from the toolchains of CLion |
| Code::Blocks          | [`editors/codeblocks/`](../editors/codeblocks) | GCC and Clang as set up in Code::Blocks    |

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

GitHub does the same for every version of `main` and keeps the file for two weeks, on the page of its run. In VS Code, **Extensions**, **…**, **Install from VSIX** installs it. Publishing one is Celeste's decision, see [Release them](#release-them).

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

GitHub does the same when something of the plugin changes, and keeps the ZIP for two weeks on the page of its run. In CLion, **Settings**, **Plugins**, the gear, **Install Plugin from Disk** installs it. Publishing one is Celeste's decision, see [Release them](#release-them).

## Code::Blocks

A plugin in C++ for Code::Blocks 25.03. It draws a notebook with the editors, icons and colors of Code::Blocks, in an ordinary tab. Its [README](../editors/codeblocks/README.md) is for users.

| File                                                                     | Responsibility                                                             |
| ------------------------------------------------------------------------ | -------------------------------------------------------------------------- |
| `core/`                                                                  | Everything without a window, which the tests compare with the website      |
| `core/json.cpp`, `notebook.cpp`                                          | Reads and writes files, as `src/model.ts` does                             |
| `core/plan.cpp`, `problems.cpp`                                          | Makes a program of the cells and reads mistakes, as `src/notebook.ts` does |
| `core/messages.cpp`, `recorder.cpp`, `streams.cpp`                       | What a program sends: marks of cells, charts, pictures and sounds          |
| `core/chart.cpp`, `markdown.cpp`, `text.cpp`                             | How charts and texts are laid out                                          |
| `core/history.cpp`                                                       | Undo and Redo for the whole notebook                                       |
| `ui/plugin.cpp`, `settings.cpp`                                          | Connects it to Code::Blocks: menus, opening files, the settings page       |
| `ui/toolchain.cpp`, `runner.cpp`, `process.cpp`                          | The compiler and options that apply, building and running                  |
| `ui/notebooktab.cpp`, `cellview.cpp`, `outputpanel.cpp`, `chartview.cpp` | The notebook, a cell, and what it shows                                    |

`core/` repeats in C++ what `planNotebook`, the file format and `chart.js` of [clover-libraries](https://github.com/clover-notebook/clover-libraries) do. Change both together.

Some traps:

- **Code::Blocks for Windows builds wxWidgets with `WXWIN_COMPATIBILITY_3_0` set to 0.** With the usual 1, a plugin compiles and starts, but calls the wrong functions and hangs. `CMakeLists.txt` sets it.
- Code::Blocks installs a `.cbplugin` only if the library inside has the name of the file before its first hyphen.
- The menu takes shortcuts before a cell gets them on Windows, so `CellView` listens to `wxEVT_CHAR_HOOK`.
- Before the plugin is removed or updated, its tabs must close, because their code goes away. So that question can't be canceled.

### Build it

It needs the [source of Code::Blocks 25.03](https://sourceforge.net/projects/codeblocks/files/Sources/25.03/) for its headers, and `npm test` once for our libraries. On Linux, also the development files of wxWidgets 3.2:

```sh
cmake -S editors/codeblocks -B build -DCODEBLOCKS_SOURCE=/path/to/codeblocks_25.03/src
cmake --build build     # makes build/notebooks-….cbplugin
CORE=build/core node --test editors/codeblocks/tests/core.test.mjs
```

On Windows it must be the compiler that comes with Code::Blocks, and it also needs the headers of wxWidgets 3.2.7. `.github/workflows/codeblocks.yml` has all the commands. Build on an old Linux, as that file does, so that the plugin also starts on others.

`tests/try.sh` and `tests/try.ps1` start Code::Blocks with the plugin, run a notebook with `F9` and save it. GitHub does this on both systems when something of the plugin changes, and keeps the files for two weeks on the page of its run, with a picture. For the version, change `VERSION` in `CMakeLists.txt`. Publishing one is Celeste's decision, see [Release them](#release-them).

## Release them

All of them are released together on [GitHub](https://github.com/clover-notebook/website-ide/releases), with one version and the tag `extensions-v` and that version:

1. Set the same version in all three, as described above, and update [`editors/release.md`](../editors/release.md), the text of the release. It names every file and says what was tested.
2. A pull request that changes this text builds and tests everything as for a release, but publishes nothing.
3. After the merge, Celeste starts [Release the extensions](https://github.com/clover-notebook/website-ide/actions/workflows/release-extensions.yml) on `main`. It tests everything again and then publishes. The files of a release can't be changed afterwards.
4. Then change the version in `build.js` of website-homepage, from which its download links come.

The release is never marked as the latest one, because the website has that place in the same list.
