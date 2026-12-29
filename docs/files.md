# Files and projects

Everything is saved as you type, in your browser. This page is about opening, arranging and keeping your files.

## Open and save

- **Files** — Drop files onto the workspace or use **File → Open files**. Press Ctrl+Shift+S to download the current file or choose **File → Export workspace ZIP** for a portable backup. Review ZIP files, skipped paths and naming conflicts before opening them. A new workspace preserves paths and keeps the original files separate. Use **File → Switch workspace** to return. Switching ends live sessions. Editor undo is temporary. Replace overwrites conflicting files. Keep both previews new names but leaves C references unchanged.
- **Whole folders** — **File → Open folder** opens a folder of your computer as a project of its own, in every main browser. Files that a build or a tool made, such as `node_modules` and object files, stay out. It is a copy: export the workspace ZIP to take your changes back. Drop a folder on the page to add it to the open project instead. When a program writes files, **Files** beside the terminal can **Keep in project** each of them.
- **History** — The clock icon on the left lists what happened to your files, newest first: created, edited with the lines added and removed, renamed, moved, formatted, deleted, imported and more. Click a line to go back to that version. The version you had stays in the list, so you can return to it. The copy button on a line opens that version as a separate file. Typing in one file stays one line for two minutes. History keeps the last 20 snapshots and deletions, and up to 60 other lines or 4 MB of them. Save a snapshot before a major edit. Opening or running a file is not listed, because it changes nothing.

## Folders and paths

- **Folders** — Choose **New folder** at the top of Explorer, or right-click a folder, a file or the empty space. Typing `src/list.c` as a new file name creates `src` too. Drag files and folders to move them, or use **Move to…**. Folders come first, and everything is sorted by name. Folders are closed when a workspace opens. The double arrow at the top of Explorer expands all of them, or collapses them if any is open. Both are also in the right-click menu. Drag the edge of the panel to resize it, or double-click it to fit the longest name in the open folders. A ZIP keeps its folders in both directions. For a separate project, choose **File → New workspace**, which starts empty, and return with **File → Switch workspace**.
- **Relative paths** — `#include "../include/list.h"` starts from the file that contains it, and `#include "include/list.h"` also works from the workspace root. Headers in a folder named `include` at the root are found by their short name, `#include "list.h"`. A notebook’s includes start from its own folder. At run time the working directory is the workspace root, so any program can open `data/input.txt` with `fopen("data/input.txt", "r")`.
- **Rename and move** — When you rename or move a file or folder, the window lists the lines in other files that name it, as they will be: `#include` lines, whole file names in quotes such as `fopen("data/input.txt", "r")`, Makefiles, CMake files, scripts, JSON and other project files, and links in Markdown. Clear the checkbox of a line to leave it as it is. A file that moves also keeps reaching the files that it includes. Lines that could mean another file, such as `$(DIR)/list.c`, are listed for you to check. Comments and prose stay as they are. History has the version before.

## Projects

- **Project settings** — Clover Notebook reads the header folders and defines of a project from its `Makefile` or `CMakeLists.txt`, so `#include "list.h"` finds `lib/list/inc/list.h` like in your own build. **Run**, **Project settings** shows and changes them. [docs/project.md](project.md) says what it can read. When a header is in a folder that the compiler doesn’t know, **Problems** offers to add it.
- **Several programs in one project** — Name the programs of a project, such as the app and its tests, in **Run**, **Project settings**: each has its main file, its arguments and, if you like, a file that it reads as input. Those of a `CMakeLists.txt` are there by themselves. Choose one beside **Run**, and it starts whichever file is open.

## Tabs and selections

- **Arrange tabs** — Drag the tab of an open file to move it. Ctrl/Cmd+click selects several tabs and Shift+click selects a range, starting from the open file. Drag one of them to move them all, or right-click one to close them all, which keeps their files, or for other actions of the group. Press Esc or click elsewhere to clear the selection.
- **Select files** — Hover over a row in Explorer or use Tab to reveal its checkbox. On a touchscreen, tap **Select files**. Check one file to reveal all boxes. Shift+click selects a range and Ctrl/Cmd+click toggles individual files. Open a file normally or click elsewhere in the workspace to clear the selection.
- **Work with a selection** — Right-click a checked row, open its **…** menu or click the selected count to open, copy, duplicate, download, snapshot or delete the group. An unchecked row’s menu acts on that file alone. Paste creates independent copies in the same workspace and selects them. The file clipboard lasts until you reload or close the tab.

## Where your work is kept

CLOVER autosaves to IndexedDB in the current browser profile. If another tab saves newer work, export your pending changes before reloading. Clearing site data removes local work.

A browser can also delete what a site saved when the computer runs out of space. The first time you change something, Clover asks the browser never to do that. Firefox shows this question, so choose **Allow**. Other browsers decide by themselves. When there is no room for a new save, the last one stays. Clover then removes the downloaded compiler, which it can download again, and tries once more. If that is not enough, it saves your work without the small steps in History. If nothing helps, it says **Not saved · storage is full** above the editor, tries again every 15 seconds and warns before you close the tab. Click that text, or choose **File → Saved work and storage**, to see whether your work is protected and to free space. Browsers rarely say how much room is really left, so the first warning can come only when space has run out.

For a shared computer, download your work and clear the site data when finished.

---

[All pages of the guide](README.md)
