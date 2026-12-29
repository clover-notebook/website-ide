# See code as blocks

- [Code map](#code-map): what calls what, without running the program
- [Visual editor](#visual-editor): build and change code as connected blocks

- **Code map** — Choose **Code map** beside the tabs to see functions, calls and variables without running the program. Select a block to trace its inputs and jump to the source. [Explore a map](#code-map)
- **Visual editor** — Open a function as connected blocks or build a program on a blank board. Review the generated source and apply it to the file or a notebook cell. [Work with blocks](#visual-editor)

## Code map

Open **Code map** beside the tabs, from **Edit** or with **Ctrl+K**. In a C or C++ editor, right-click a name and choose **Code map** to start there. The map reads the current edits locally, including referenced workspace headers. **All source files** includes C and C++ source files across the workspace, matching a project build. This switch leaves the build settings alone. A notebook uses its declarations followed by its code cells in document order, independent of the order you last ran them.

- **Read the arrows.** A solid arrow points from a caller to a function. A dashed arrow shows a use, such as a function reading a global or a cell reusing another cell’s variable. A loop shows recursion. **×2** means two places in the source, even if a loop runs the call many times.
- **Inspect a block.** **IN**, **VAR** and **OUT** show parameters, locals and return expressions. The panel includes adjacent documentation comments and matching library signatures when available. Choose **Connections** to follow callers, inspect arguments and see what uses a result. For example, `int total = score(round, 2)` shows which parameter receives `round` and which receives `2`. **Steps** shows the statements and branches in source order. Select a line link or double-click a name to open the source.
- **Find a symbol.** Search includes variables beyond the first 14 rows on a block. **Focus** shows the selected block and its direct connections. Large diagrams open in this mode automatically. Search and the details panel still cover the whole map.
- **Arrange and export.** Drag the background to pan, scroll or pinch to zoom, or use the controls below the canvas. Drag a variable out of its block to pin it separately and back to unpin it. The details panel also offers **Pin to map**. **Fit diagram** shows the whole layout. **Reset layout** clears manual positions and pins. **SVG** downloads the current diagram, including blocks outside the viewport. The arrangement lasts until you close the map or change the file set. Moving a block never edits code.

The map uses syntax and names. It reads C and C++ source, headers, notebooks and snippets in `.txt` files. Macro expansion, conditional compilation, overload selection and runtime dispatch can affect the real call path. The map labels missing, ambiguous or indirect targets and warns about incomplete syntax. For actual values during a run, use the [execution visualizer](debugging.md#execution-visualizer). Maps accept up to 2 MiB of source across the selected files.

## Visual editor

Choose **Edit → Visual editor** or select a function in **Code map** and choose **Edit visually**. In a notebook, select a code or declarations cell. Each board represents one scope, such as a file, function or branch. Use the board selector or **Up one board** to move between them.

To start from scratch, choose **File → New file**, name the file and check **Start with blocks in an empty file**. Add **Main**. To make a program that prints 42, add **Variable**, select the dot beside its value and choose **Operation**. Set the operator to `*` and the two inputs to `6` and `7`. Add **Print number** and choose the variable as its value. **Review code** shows the result before you apply it.

- **Add and connect.** Click a block in the palette or drag it onto the board. Connect a value dot to an input by dragging between them or selecting each in turn. Select an input to see replacement values, including variables and functions in scope. Connecting a variable uses its name. Reusing an expression copies it, so a call used twice runs twice.
- **Work with arrays.** Start with **Array** and rearrange its list of values. Use **Set item** to write to an index and **Lookup** to read from it. The first index is zero.
- **Control the order.** Connect an arrow to the top of the step that should come next. Use the properties panel to move, duplicate or remove steps and change parameters. Open a branch or loop to edit its body. Dragging a title only changes the layout.
- **Review and apply.** Changes stay in a temporary draft until **Apply to code**. Connect or remove loose values first. **Next change** and **Previous change** move between edits on both sides. **Download code** saves a copy of the generated file or the selected cell. Applying updates only the current source and opens the change you selected. It records the edit in **History** and leaves previous notebook results visible until you run again. Closing or switching back to the map asks before discarding a changed draft. Positions last for the editing session.

The board follows the language of the current file or notebook. C++ adds namespaces, classes, streams and range loops. In a notebook, use a declarations cell for functions and a code cell for statements. After applying a change in a project with several programs, choose the program that uses the edited file beside **Run**. Press **F8** to build and run it.

The visual editor preserves unrecognized constructs as **Source** or **Expression** blocks. It keeps untouched formatting and comments, and uses the editor’s indentation setting for new code. Renaming a declaration also changes its uses in raw text, such as `(double)count`. A name that is already used there, or is a word of C or C++, has to be changed before you go on. A warning shows uses that it can’t be sure of, such as one inside a macro, and uses of a variable that you removed. Check other files and cells separately, or rename with F2, which follows them. The board checks connections and fields. Use your compiler to check types and the complete program.

---

[All pages of the guide](README.md)
