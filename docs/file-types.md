# Every file type, and printing

- **Any file type** — Clover opens every file. C and C++ files, notebooks and Markdown get their own tools. Makefiles (`Makefile`, `.mk`) and CMake files (`CMakeLists.txt`, `.cmake`) get syntax colors from your theme, but Clover does not run them. In a Makefile, the Tab key inserts the real tab that `make` needs. Any other text, such as `.gitignore` or `.py`, opens in the plain editor. Line endings and the text encoding stay as they were. A file that is not text shows its size and a download button. Clover keeps it byte for byte, and programs can read it with `fopen`. A damaged notebook opens as text so that you can repair it. Each file can hold up to 4 MiB.

## Viewers

- **Image viewer** — PNG, JPEG, WebP and BMP images open as pictures, with zoom, fit to window and a checkerboard behind transparent parts. So do PPM, PGM and PBM files, the simplest formats for a C program to write. When one is stored as text, a switch above the picture opens it in the editor. A damaged PPM file says what is wrong with it.
- **PDF viewer** — A PDF opens as pages, with zoom, text you can select and copy, links and a search through the whole file (**Ctrl+F**). **Ctrl** and the mouse wheel zoom too. Only the pages near the visible one are drawn, so files with hundreds of pages scroll smoothly. Protected files ask for their password. The viewer is downloaded the first time you open a PDF, about 600 KB, and then works offline. It shows filled-in forms but can’t edit them, and it never runs scripts from a PDF.
- **JSON tree** — A `.json` file opens as a tree that you can fold, with numbers and text exactly as written in the file. Switch between **Tree** and **Text** above it. Double-click a value, or press Enter on it, to edit it in the text. If the file is not valid JSON, Clover says what is wrong and takes you to the line. Files with more than 300,000 values or 500 levels open as text only.
- **CSV and TSV files** — They open as a table with fixed column names and line numbers. Clover finds the separator and the header row, and you can change both above the table. **Ctrl+F** filters the rows. Click a cell to see its full value and press Ctrl+C to copy it. Choose **Text** to edit the file, or double-click a cell to edit its line. A warning below the table points to rows with missing or extra values and to quotes that are never closed.
- **Hex viewer** — A file that is not text opens with its bytes and text side by side. Find text or bytes, go to an offset, select and copy bytes as hex, and read the selected position as each C type, from `int8_t` to `double`, in either byte order.

## Markdown

- **Markdown files** — A `.md` file opens as a page with the look of GitHub: tables, task lists, alerts, footnotes, emoji and colored code. Choose **Text** above it to edit and **Preview** to return. The **Outline** in the Explorer lists its headings, and a click goes to one. Links to other files open them here, and images come from the workspace. Clover does not load images from other sites, such as build badges, and shows their description instead. Formulas (`$x^2$`, `$$…$$` or a `math` code block) and `mermaid` diagrams are drawn by GitHub’s rules, so what works here works there. In a list, use a `math` code block for a formula on its own lines, because GitHub does not draw `$$` there. A mistake in a formula shows when you point at it, and one in a diagram appears above its text.
- **Print Markdown** — The download button above a Markdown file opens **Print or save as PDF**, **Download Markdown** and **Download as web page**. The first and last are in the File menu too. Pages look like the preview, in light colors: long code lines wrap, and wide formulas and tall diagrams shrink to fit. For a PDF, choose **Save as PDF** in the browser’s print window. The web page is one `.html` file with its images and fonts inside.

## Print code

- **Print and export code** — **Ctrl+P** or **File → Print or export** opens a window with a preview of the finished pages. It takes one file, the open tabs, all code files or everything, and right-clicking selected files or a folder prints just those. Choose a design (Clover, Simple, Window or Listing), light, dark or black and white, and what to show: line numbers, border, file names, title and date, page numbers, contents and a title page. The title page also says in small which version of Clover Notebook it comes from. Save the result as a PDF, print it, or download a web page or pictures (up to 50 pages). Clover remembers the choices. Long lines continue on the next row. Notebooks print their code, notes and text output, and only name their charts and pictures.

---

[All pages of the guide](README.md)
