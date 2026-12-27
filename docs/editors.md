# Clover Notebook in other editors

The notebooks of Clover Notebook (`.ccnb` and `.cppcnb`) can also open inside other editors. Both the notebook and its compiler are the ones of the website, not a second version of them, so they behave the same and every improvement reaches all of them.

| Editor  | Where                                  |
| ------- | -------------------------------------- |
| VS Code | [`editors/vscode/`](../editors/vscode) |

## How it works

The extension shows the built website in a panel, at `index.html?host=<editor>`. With `?host`, `src/host/` connects the page to the editor around it:

- **The editor owns the files.** It gives the page the text of the notebook and the project's other files. The page sends the whole notebook back after each change, and the editor saves it, undoes changes and shows differences like for any other file. The page itself stores nothing in the browser.
- **The page shows only the notebook.** What the editor already has is hidden: tabs, the Explorer, workspaces, GitHub and the menu items for them. In `menus.tsx`, `alone: true` marks an item that only the website has.
- **Shortcuts that the page doesn't use go to the editor**, such as Ctrl+Shift+F. Ctrl+P and other keys that open something of the editor always do.

Without `?host`, nothing of this runs. It also has no effect on the published website, where a stranger’s page could otherwise pose as an editor.

### Messages

`src/host/protocol.ts` lists all messages. They are plain JSON. The page looks for a function `window.cloverHost(json)` to send them. If there is none, it sends `{ clover: message }` to the window around it with `postMessage`. It receives `{ clover: message }` through `postMessage` in both cases.

1. The page sends `ready`, and the editor answers with `open`: the notebook, the other files, light or dark, and the settings and libraries that the page sent earlier.
2. The page sends `edit` with the full text after each change, `write` for a file that a program made and the user keeps, and `rename` when a notebook changes between C and C++.
3. The editor sends `text` when the notebook changed outside of the page, such as by Undo or Git, and `files` when other files changed.
4. Before the editor saves by itself, it sends `flush`. The answer `flushed` has the text if there is one that wasn't sent yet. When the user presses Ctrl+S in the page, `edit` always comes before `save`.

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
