# Notebooks for Code::Blocks

Opens `.ccnb` (C) and `.cppcnb` (C++) notebooks as a tab of Code::Blocks. Write code in cells, run them in any order, and see the results and charts below each one. Free and open source under the MIT license.

For Code::Blocks 25.03 on Windows (64-bit) and Linux.

## Install

1. In Code::Blocks, choose **Plugins**, **Manage plugins…**, **Install new**, and pick the `.cbplugin` file for your system.
2. If you don't have administrator rights, untick **Install system-wide** first. On Linux this is nearly always needed.

To remove it, select **C and C++ notebooks** in the same window and choose **Uninstall**.

## Use

- **File**, **New** has a C notebook and a C++ notebook. Notebooks in a project open from its tree.
- `Shift+Enter` runs a cell and goes to the next one. `Ctrl+Enter` stays in the cell.
- Without an open project, **Build and run** (`F9`), **Run** and **Abort** of Code::Blocks work on the open notebook. With one, they stay about the project.
- Notebooks use the compiler and options of their project, or else the default compiler. **Settings**, **Compiler…** changes them. **Settings**, **Editor…**, **C and C++ notebooks** adds a standard, more options and program arguments, only for notebooks.
- `plot.h`, `picture.h`, `sound.h`, `stats.h`, `stb_ds.h`, `cJSON.h` and `raymath.h` are included.

## Good to know

- A notebook runs only when you ask for it, never because it was opened.
- To go on from earlier cells, the program runs them again and leaves out what they printed. They get the same input, time and random numbers as before. If a cell writes a file, it does so again.
- The compiler must be GCC or Clang. Visual C++ can't run notebooks.
- Completion, **Search**, **Find** and printing of Code::Blocks only know its own editor, so they don't work in a notebook. The debugger doesn't either.
- Your code never leaves your computer.

How it is built and tested is in [docs/editors.md](../../docs/editors.md#codeblocks).
