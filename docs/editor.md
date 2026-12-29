# Write code

What helps while you write: suggestions, fixes, search and renaming. The keys are on the [page of shortcuts](shortcuts.md).

## Mistakes and fixes

After Run or Build, Clang errors and warnings appear at the end of the relevant line. Hover for all messages there. Toggle inline messages under Settings → Editor. Editing clears old messages.

Clang looks for mistakes shortly after you stop typing and underlines them, in files, headers and notebook cells. It starts with your first edit or run, because the compiler is a large download. A header is checked as a part of a program that includes it. Mistakes of the linker, such as a missing function, only show when you build. Turn it off under **Settings**, **Editor**, **Find mistakes while you type**.

For common printf and scanf format warnings, Clover explains the type or argument mismatch inline. Open Problems for the explanation alongside the original Clang warning. Run → Build only checks the program without executing it. No edits are applied.

- **One-click fixes** — Problems offer their fix: insert the missing `;`, add the right `#include`, correct a `printf` format, and what else Clang suggests. Click it under **Problems** or in the message at the code, or press **Ctrl+.** in the line. Headers of your own project are found too.

## Suggestions

The names of your own project come first: variables, functions, types and macros of the open file, of the notebook cells before, and of your headers that it includes. A thin line separates them from what libraries and the language offer. **Tab** or **Enter** takes the highlighted one, and **Ctrl+Space** opens the list at any time.

A name of yours is above the line when one of its words begins with what you typed, such as `list_count` for `co`. A word that is already complete, such as `else`, stays highlighted below the line.

## Look things up

- **Information on hover** — Rest the pointer on a name to see its type or declaration, the comment written above it and the file it comes from. It knows the types that `auto` leaves out, and while the debugger is stopped it shows the value too. Turn it off in **Settings → Editor**.
- **Documentation comments** — Use `///` for one line or `/** … */` for a block. Clover shows these comments in bold teal in C files, headers and notebook code cells.

### Function parameters

Signature help covers direct calls in C files and notebooks. It reads workspace declarations and included headers, plus an offline index generated from the packaged Clang headers, with the functions that C23 added. For 30 sets of headers that Clover cannot compile, such as MPFR, GMP, POSIX, zlib, curl, OpenSSL, SDL2, OpenGL and GSL, it downloads a list of functions once a file includes them. They only help you write: such a program still has to be built elsewhere. Built-in signatures are reference information and may also appear before an include has been added. The compiler determines availability in your selected C standard. Some headers omit argument names. In those cases Clover displays types and common argument roles where known. Macro-generated declarations and indirect calls can be missed.

In C++ the compiler answers instead. It also knows methods, constructors, templates and lambdas, shows the defaults, and lists only the functions of a name that fit the arguments written so far.

## Find and replace

- **Find anything** — Press **Ctrl+K** and type a part of a name. It finds files, functions, types, macros, variables outside of functions, and every command, in all files and notebooks of the project. `area` also finds `geo::Circle::area()`.
- **Find and replace in all files** — **Ctrl+Shift+F** searches every file and notebook, with match case, whole words and patterns (regular expressions). The arrow beside it opens **Replace**: the list shows the new text at each place, and you replace one, a file or everything. In a pattern, `$1` is its first group. **Undo** takes the last replacement back, also from hundreds of files.
- **TODO Explorer** — Open the checklist in the left rail. Browse TODO, FIXME and BUG comments grouped by file, filter by tag or text, and click a task to jump to the marker. **How to add a task** at the bottom unfolds to show the comments to write. Only C comments in files, headers and notebook code are indexed. In the code, the words TODO, FIXME and BUG have a background in the same three colors, which stay the same in every theme.

## Rename a symbol

Right-click a name and choose **Rename symbol**. It works on variables, parameters, functions, structures, unions, enums and their values, typedefs, fields, labels, `#define` names and macro parameters. For example, renaming the `size` field of one structure leaves the `size` fields of others alone, along with variables called `size`, comments and strings. A structure and its typedef change together when they share a name.

In C++ it also works on classes with their constructors, methods with the ones that override them, namespaces, templates and lambdas. Clang reads your programs for this and checks the result before anything changes, so a new name that would break the code or change its meaning is refused with the reason. A name that the language needs, such as `begin` for a loop over your own class, is refused too.

The rename covers every file that shares the name: a header and the files that include it, or a function and the files that declare it. Separate programs in the same workspace are not affected. The preview lists each line, and Clover refuses a new name that would clash or change what other code means. It also refuses names that come from a library, names built with `##`, and fields it cannot trace to one structure. Text made with `#`, such as `#x` in a macro, prints the new name.

## Two files, or Vim

- **Two files side by side** — **Shift+F4** shows the header next to its source, or the file you had open before. You can also choose **Open beside** in a file’s menu, or drag a tab onto the editor. Menus, Run and shortcuts follow the file you clicked last. Drag the line between them to change their width.
- **Vim controls** — Turn them on in **Settings → Editor** to edit files and notebooks with the keys and modes of Vim. The status bar shows the mode. `:q` closes a tab and always keeps your changes, `:e list.c` opens a file, `:vs` shows two side by side, `:make` runs the program, and `gd`, `gr`, `gf` and `]d` go to a definition, its references, an included file and the next problem. `:help` shows a short guide. Browsers keep Ctrl+W, Ctrl+N and Ctrl+T for themselves. Key mappings such as `:imap jk <Esc>` last until you reload the page.

---

[All pages of the guide](README.md)
