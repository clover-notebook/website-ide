# Clover Notebook

Notebooks for C and C++, right inside VS Code. Write code in cells, run them in any order, and see the results, charts and pictures below each one.

**There is nothing to set up.** The compiler (Clang), every version of C from C90 to C23 and of C++ from C++98 to C++26, and popular libraries such as raylib, SQLite and cJSON come with the extension. It also works without an internet connection.

![A C notebook with a chart in VS Code](https://raw.githubusercontent.com/clover-notebook/website-ide/main/editors/vscode/images/notebook.png)

## Start

1. Open the Command Palette (`Ctrl+Shift+P`) and choose **Clover Notebook: New C Notebook** or **New C++ Notebook**. Or open any `.ccnb` or `.cppcnb` file.
2. Write code in a cell and press `Shift+Enter`.

```c
#include <math.h>
#include "plot.h"

for (int i = 0; i <= 100; i++)
    plot("sine", i / 10.0, sin(i / 10.0));
```

## What you get

- **The same notebook everywhere.** It is the notebook of [Clover Notebook](https://clover-notebook.net), so a file looks and runs the same here and in the [online IDE](https://ide.clover-notebook.net).
- **Your project’s files.** Cells can include the headers of your project and read its data files. Files that a program writes stay in the notebook until you choose to keep them.
- **Real files.** Saving, Undo, Git and comparing versions work as for any other file in VS Code.
- **Help while you type:** completion, mistakes as you make them, fixes with one click, and the parameters of each function.
- **Tools to understand a program:** its variables, a step-by-step visualizer, coverage, a profiler, and checks for memory mistakes.

## Good to know

- Programs run in a sandbox (WebAssembly). They can’t open network connections or change files on your computer.
- In a very large project, a notebook gets the 1,500 files nearest to it, up to 24 MB.
- VS Code in the browser (vscode.dev) is not supported yet. The [online IDE](https://ide.clover-notebook.net) opens the same files there.
- Your code never leaves your computer. The extension collects no data.

Free and open source under the MIT license. [Report a problem](https://github.com/clover-notebook/website-ide/issues)
