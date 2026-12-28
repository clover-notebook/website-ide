# Clover Notebook in other editors

The notebooks of Clover Notebook (`.ccnb` and `.cppcnb`) can also open inside other editors. Both the notebook and its compiler are the ones of the website, not a second version of them, so they behave the same and every improvement reaches all of them.

| Editor  | Where                                  |
| ------- | -------------------------------------- |
| VS Code | [`editors/vscode/`](../editors/vscode) |
| CLion   | [`editors/clion/`](../editors/clion)   |

## How it works

The extension shows the built website in a panel, at `index.html?host=<editor>`. With `?host`, `src/host/` connects the page to the editor around it:

- **The editor owns the files.** It gives the page the text of the notebook and the project's other files. The page sends the whole notebook back after each change, and the editor saves it, undoes changes and shows differences like for any other file. The page itself stores nothing in the browser.
- **The page shows only the notebook.** What the editor already has is hidden: tabs, the Explorer, workspaces, GitHub and the menu items for them. In `menus.tsx`, `alone: true` marks an item that only the website has.
- **Shortcuts that the page doesn't use go to the editor**, such as Ctrl+Shift+F. Ctrl+P and other keys that open something of the editor always do.

Without `?host`, nothing of this runs. It also has no effect on the published website, where a stranger’s page could otherwise pose as an editor.

### Messages

`src/host/protocol.ts` lists all messages. They are plain JSON. The page is in a frame, and exchanges `{ clover: message }` with the page around it through `postMessage`.

1. The page sends `ready`, and the editor answers with `open`: the notebook, the other files, light or dark, and the settings and libraries that the page sent earlier.
2. The page sends `edit` with the full text after each change, `write` for a file that a program made and the user keeps, and `rename` when a notebook changes between C and C++.
3. The editor sends `text` when the notebook changed outside of the page, such as by Undo or Git, and `files` when other files changed.
4. When the editor saves by itself, it sends `flush`. The answer `flushed` has the text if there is one that wasn't sent yet. When the user presses Ctrl+S in the page, `edit` always comes before `save`. It also comes before `close`, for `:q` in Vim.

An extension that people installed has its own copy of the page, so the two always fit together. Still, only add to the messages, because every extension has to follow.

## VS Code

| File                | Responsibility                                                             |
| ------------------- | -------------------------------------------------------------------------- |
| `extension.ts`      | Starts everything, and has the commands                                    |
| `notebookEditor.ts` | The editor for one notebook: messages, saving, renaming                    |
| `files.ts`          | The project's files that a notebook gets, at most 1,500 files and 24 MB    |
| `server.ts`         | Gives the page to VS Code                                                  |
| `memory.ts`         | Settings and added libraries, for all projects                             |
| `smallestChange.ts` | Changes only the part of the file that differs, so that Undo stays precise |

A page inside VS Code can't start workers from the files of an extension, and Clover Notebook needs several. So `server.ts` starts a small web server that only this computer can reach. It answers only with the files of the page, only at an address with a random secret, and only while VS Code is open.

### Try it

```sh
npm run build
npm run editors
code --extensionDevelopmentPath="$PWD/editors/vscode/dist" some-folder
```

`tests/host.spec.ts` checks the page with a small stand-in for an editor, and `tests/host-server.test.ts` the web server. Neither opens VS Code itself, so try a change there too.

### Make a version

1. Set `version` in `editors/vscode/package.json` and describe the changes in its `CHANGELOG.md`.
2. After `npm run build` and `npm run editors`, make the file that people install:

```sh
cd editors/vscode/dist
npx @vscode/vsce@4.1.1 package --no-dependencies
```

GitHub does the same for every version of `main` and keeps the file for two weeks, on the page of its run. In VS Code, **Extensions**, **…**, **Install from VSIX** installs it. Publishing one is Celeste's decision.

## CLion

The plugin is in Java, and works in CLion 2026.3 and later.

| File                                              | Responsibility                                                       |
| ------------------------------------------------- | -------------------------------------------------------------------- |
| `NotebookEditorProvider.java`                     | Opens notebooks with the page, and their text in a second tab        |
| `NotebookEditor.java`                             | The editor for one notebook: messages, saving, renaming              |
| `ProjectFiles.java`                               | The project's files that a notebook gets, with the limits of VS Code |
| `PageServer.java`                                 | Gives the page to the browser of CLion, as in VS Code                |
| `Memory.java`                                     | Settings and added libraries, for all projects                       |
| `Keys.java`                                       | Runs CLion's action for a shortcut that the page doesn't use         |
| `SmallestChange.java`                             | Changes only the part of the file that differs                       |
| `NotebookFileType.java`, `NewNotebookAction.java` | The file type, and **New**, **C/C++ Notebook**                       |

Two things differ from VS Code:

- **CLion saves at once** and can't wait for an answer to `flush`. When the page answers with words that CLion didn't have, the plugin saves a second time.
- **CLion looks at shortcuts before the page does**, but only takes those whose action makes sense in a notebook, such as Ctrl+S or Ctrl+Shift+F. Ctrl+Z, Ctrl+/ and Shift+Enter reach the page.

### Try it

You need Java 25. Gradle downloads itself and, the first time, CLion (2 GB). With `-PclionPath=…` it uses an installed one instead.

```sh
npm run build
npm run editors
cd editors/clion
./gradlew test         # opens notebooks in a window, with the browser of CLion
./gradlew runIde       # opens a CLion with the plugin, which asks for a license
./gradlew buildPlugin  # makes the ZIP in build/distributions/
```

The tests type with real keys, so leave the keyboard alone meanwhile. Without a screen, start them with `xvfb-run`. They use the parts of CLion, but not its whole window.

### Make a version

1. Set `version` in `build.gradle.kts` and describe the changes in `change-notes` in `plugin.xml`.
2. `./gradlew buildPlugin verifyPlugin` makes the ZIP and runs the checks of the JetBrains Marketplace.

GitHub does the same when something of the plugin changes, and keeps the ZIP for two weeks on the page of its run. In CLion, **Settings**, **Plugins**, the gear, **Install Plugin from Disk** installs it. Publishing one is Celeste's decision.
