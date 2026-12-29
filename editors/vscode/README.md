# Clover Notebook

Notebooks for C and C++ in VS Code. Write code in cells, run them in any order, and see the results, charts and pictures below each one.

![A C notebook with a chart in VS Code](https://raw.githubusercontent.com/clover-notebook/website-ide/main/editors/vscode/images/notebook.png)

## Start

1. Choose **File**, **New File…**, **New C Notebook** or **New C++ Notebook**. Or open any `.ccnb` or `.cppcnb` file.
2. Write code in a cell and press `Shift+Enter`, or `Ctrl+Enter` to stay in the cell.

```c
#include <math.h>
#include "plot.h"

for (int i = 0; i <= 100; i++)
    plot("sine", i / 10.0, sin(i / 10.0));
```

## Compilers

Click the compiler at the top right of a notebook to choose one:

- **GCC and Clang** on your computer. The ones in `PATH` and in the usual folders are found automatically. Add others with `cloverNotebook.compilers`.
- **Built-in Clang**, which needs no installation or internet connection. It also has libraries such as raylib, SDL, SQLite and cJSON. Its programs run in a sandbox.

Visual C++ (`cl.exe`) can’t run notebooks yet.

## What you get

- **Variables stay.** A cell goes on from what ran before it. With **Cell Order…**, each run starts from the top instead.
- **Your project’s files.** Cells can include its headers and read its data files.
- **Charts, pictures and sounds** below the cell, with the headers `plot.h`, `picture.h` and `sound.h`.
- **Help while you type:** suggestions, parameters, information on hover, and mistakes as you make them.
- **Input.** When a program reads a line, VS Code asks you for it.
- **Checks for memory mistakes** and undefined behavior.

## Settings

Search for `cloverNotebook` in the settings, or click the gear in a notebook. There you find the C and C++ standard, warnings, optimization, checks, header folders, macros, options for the compiler and the linker, and the arguments, folder, environment and time limit of programs. Each project can have its own.

## Good to know

- To go on from earlier cells, the program runs them again and leaves out what they printed. They get the same input, time and random numbers as before. If a cell writes a file, it does so again.
- In a folder that you don’t trust yet, notebooks open but nothing runs.
- VS Code in the browser (vscode.dev) is not supported.
- Your code never leaves your computer. The extension collects no data.

Free and open source under the MIT license. [Report a problem](https://github.com/clover-notebook/website-ide/issues)
