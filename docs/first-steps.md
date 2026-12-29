# First steps

Open [ide.clover-notebook.net](https://ide.clover-notebook.net/), press Run, and look around from there.

## Find your way

- **Start page** — Clover opens here on a first visit, with a few example files in the Explorer. Close every tab to return to your recent files, short guides to Clover, the latest updates and links to the source and credits. **See more** opens an update as a short article with pictures.
- **Source file tutorial** — The same for a normal file, in the same two places: a small C program, `getting-started.c`, whose comments show how to run it, answer its input and find a mistake.
- **Notebook tutorial** — Choose **Notebook tutorial** under **Get started** on the start page, or in the **Help** menu. It is a notebook of short examples to run and change: how a cell compares to code in `main`, shared variables, functions, input, and a complete small report. It opens as a file of your own, `getting-started.ccnb`, and choosing it again returns to that file.
- **Guided tour** — A first visit offers a short tour in a small card in the corner. It lights up one part of the window after the other, from the files to the settings, and opens nothing for good. It is optional: start it later under **Get started**, in the **Help** menu or in **Settings**, and leave it at any time with Esc.
- **Languages** — Clover Notebook speaks English, French, Spanish, Italian, German, Portuguese, Russian, Chinese, Japanese, Korean and Arabic. It starts in the language of your browser. Choose another one at the bottom of the start page or in **Settings → Editor**. In Arabic the whole interface runs from right to left, while code, charts and terminal output keep their direction. Messages from Clang, the example programs and the news stay in English. A link can choose the language for someone who has not chosen one yet, such as `?lang=fr`. Each language is downloaded only when it is used.

## Run something

- **Program** — Open `main.c` and press **F8**. The first build fetches about 29 MB of toolchain assets. The IDE verifies them against its build manifest, then caches them when storage is available.
- **Input** — `scanf`, `fgets`, and `getchar` wait for input in the terminal. Press Enter to submit a line and Ctrl+D to send EOF. Use Shift+F8 to stop a program.
- **Libraries** — The boxes icon opens the library picker. Insert a header or open a standalone example. The example runs when you press Run. Press **+** beside **Your libraries** to [add your own](libraries.md).

## Notebooks

- **Notebook** — Open `signals.ccnb`, change `amplitude`, and press **Run All**. Click a series in the legend to hide it, hover to inspect samples, or download a PNG.
- **Insert a cell** — Hover between two cells and choose **+ Code** or **+ Markdown**. You can also tab to the buttons. The buttons at the bottom always append a cell.
- **Execution mode** — Choose **Free** (the default) or **Top to bottom** in the notebook toolbar. Press **Ctrl+Enter** to run just the selected cell in Free mode, or start fresh and run through that cell in Top to bottom mode. **Run All** always starts at the top. The mode is saved with each notebook. [How notebook sessions work](ccnb.md#execution-order)

The [notebook format](ccnb.md) has everything about cells, sessions and the file itself.

### In other editors

Extensions for **VS Code**, **CLion** and **Code::Blocks** open and run `.ccnb` and `.cppcnb` files with the GCC or Clang on your computer. VS Code can also use the compiler of this website. They are not published yet. [How it works and how to try it](editors.md)

---

[All pages of the guide](README.md)
