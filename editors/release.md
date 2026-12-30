The notebooks of Clover Notebook, right inside the editor you already use. Open a `.ccnb` file for C or a `.cppcnb` file for C++, write code in cells, run them in any order, and see the results and charts below each one. Free and open source.

![A C notebook with a chart in VS Code](https://raw.githubusercontent.com/clover-notebook/website-ide/extensions-v0.1.0/editors/vscode/images/notebook.png)

## Which file

| Editor                                | File                                                |
| ------------------------------------- | --------------------------------------------------- |
| VS Code 1.105 or later                | `clover-notebook-vscode-0.1.0.vsix`                 |
| CLion 2026.3 or later                 | `clover-notebook-clion-0.1.0.zip`                   |
| Code::Blocks 25.03 on Windows, 64-bit | `notebooks-0.1.0-codeblocks-25.03-windows.cbplugin` |
| Code::Blocks 25.03 on Linux           | `notebooks-0.1.0-codeblocks-25.03-linux.cbplugin`   |

## Install

- **VS Code:** open **Extensions**, click **…**, choose **Install from VSIX…** and pick the file.
- **CLion:** open **Settings**, **Plugins**, click the gear, choose **Install Plugin from Disk…** and pick the ZIP as it is, without unpacking it. Safari on a Mac may unpack it by itself: then download it with another browser.
- **Code::Blocks:** open **Plugins**, **Manage plugins…**, choose **Install new** and pick the file. Untick **Install system-wide** first if you don’t have administrator rights. On Linux this is nearly always needed.

They aren’t in the marketplaces of these editors yet, so new versions don’t install by themselves.

## What you get

- **Your own compiler.** Cells are built with GCC or Clang from your computer, or from CLion or Code::Blocks. VS Code also has a built-in Clang, which needs no installation.
- **Variables stay.** Each cell goes on where the last one ended.
- **Your project’s files.** Cells can include its headers and read its data files.
- **Charts, pictures and sounds** below the cell, with `plot.h`, `picture.h` and `sound.h`, which are included.
- **The same files everywhere,** also on [ide.clover-notebook.net](https://ide.clover-notebook.net) and in the [desktop app](https://github.com/clover-notebook/desktop-ide).

## Good to know

This is the first version. Here is what was tested:

- **VS Code:** by hand on Linux. On Windows and macOS, automatic tests ran cells with installed compilers, but nobody has used the extension in VS Code there yet. Cursor and VSCodium weren’t tried.
- **CLion:** with automatic tests on Linux, inside parts of CLion. Nobody has used it in the complete CLion yet.
- **Code::Blocks:** with automatic tests that run and save a notebook in the real program, on Windows and Linux.

Visual C++ can’t run notebooks. Please [tell us what goes wrong](https://github.com/clover-notebook/website-ide/issues).
