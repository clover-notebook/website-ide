# Compiler, C and C++

Clang 22 runs in your browser. Every version of both languages is included.

- [Compiler settings](#compiler-settings), and what works in C23
- [C++](#c)

## Compiler settings

**Compiler settings** offer every version of C: C90 (also called C89), C99, C11, C17 (also called C18), C23 and their GNU variants. The default is C17. Workspaces share the same compiler and interface settings. The C menu shows the ISO publication year beside each standard. In Compiler settings, select an optimization level to see how it affects build time, speed or file size. You can also set arguments and a run timeout. **Strictness** decides how many warnings you see. The first C or C++ file or notebook that you create opens a small window that asks for the standard and the strictness, with an example. **Guided setup** opens it again. The question mark beside **GNU extensions** and beside the standards in Settings explains what the GNU variants add.

| Strictness        | Clang options                                                                                          |
| ----------------- | ------------------------------------------------------------------------------------------------------ |
| Relaxed (default) | Clang’s own warnings, without two that GCC only gives on request. Close to a default build in VS Code. |
| Balanced          | `-Wall`                                                                                                |
| Strict            | `-Wall -Wextra`                                                                                        |
| Expert            | `-Wall -Wextra -Wpedantic -Wconversion -Wshadow`                                                       |

Notebooks leave out warnings about unused and repeated names, because a later cell can use what an earlier one declares.

Clang targets wasm32-wasi. Language mode and library availability are separate. Native system SDKs, arbitrary binaries, OS process creation, and hardware access are outside the target.

**C23 and GNU23** use a newer C library, which Clover Notebook downloads with the first such program, about 0.6 MB. [C23_compat](https://github.com/S-L-A-K-E-R/C23_compat) adds what that library still lacks, and its [documentation](https://github.com/S-L-A-K-E-R/C23_compat/blob/main/docs/README.md) explains what C23 added to each header, with examples. Besides our own checks, the C23 tests of [glibc](https://sourceware.org/glibc/) and [GCC](https://gcc.gnu.org/) run on it, and [their results](https://github.com/S-L-A-K-E-R/C23_compat/blob/main/INDEPENDENT.md) are public. This library also has `setjmp`, `signal`, `clock` and `long double` in `printf`, which C17 and older lack here. Some things of C23 do not work:

- WebAssembly has no rounding modes and does not record floating-point exceptions. The functions of `<fenv.h>` are there and say so.
- The threads of `<threads.h>` take turns, [as in C++](#c), so they do not make a program faster.
- Decimal floating-point types, types such as `_Float32`, `[[unsequenced]]` and `[[reproducible]]`, and storage classes in compound literals are not in Clang 22.
- The functions that C23 makes optional are left out: `totalorder`, `totalordermag`, `getpayload`, `setpayload` and `setpayloadsig`, and the time bases beyond `TIME_UTC`.
- Clang does not know `%w32d` yet. It works, but Clang warns about it.
- `setjmp` needs a browser from 2025 or later.

In C17, include `<stdbool.h>` for `bool`, `true` and `false`, and use `printf("%d", hey)` for a boolean’s numeric value.

Run the file that contains `main`. When a function, class or global variable is defined in another source file, Clover links that file too and lists it in the terminal under **Linked automatically**. **Choose source files** below the output lets you pick the files yourself, until you reload. Clover does not guess when two files define the same name, and never adds a file that has its own `main`. Turn on **Link all source files** to build every C and C++ file together instead. Notebooks build independently. The Run menu also supports building without execution and downloading the linked WebAssembly module. Programs using CLOVER imports need a matching host.

**Terminal settings** control when the panel opens and whether it sits below the editor, docks on the right, floats, or fills the workbench. Drag a dock divider to resize. Choose **New window** in the same menu to move it to a browser window of its own, for example on a second screen. It stays connected: output, input, F8 and Shift+F8 work there. Press its pin, or choose **Window on top** in the menu, to keep it above all other windows. Firefox, Chrome and Edge can do this. Close that window to put the terminal back. It closes with the main window, where the program runs. While the terminal is empty, a few plants grow in it. They make way for output, and only stay on the right side when there is room beside it. Turn them off with **Plants in the empty terminal**, or right-click the terminal and choose **Plant animation**. That menu also copies, pastes and clears. In manual mode use the status bar to answer an input request. On narrow screens the right panel stacks below the editor.

**Virtual files** are isolated to one program run or notebook session. The other workspace files, except notebooks, are readable via `fopen`. New or modified top-level files up to 4 MiB each appear in the terminal's Files panel for download, up to 50 files. They do not overwrite workspace files.

## C++

The name of a file decides its language: `.cpp`, `.cc`, `.cxx` and `.C` are C++, and `.c` is C. The button beside Run, the icons and the status bar follow the open file. When a `.c` file has C++ in it, Clover offers to rename it to `.cpp`. A `.h` file is read as C++ when its contents or the files around it are.

- **Every standard**, from C++98 to C++26, and the GNU variants. The default is C++23, the latest published one. It is a setting apart from the one of C.
- **The C++ standard library** is libc++ 23, with exceptions, RTTI, templates such as `<ranges>` and `<format>`, coroutines and `<filesystem>`. Clover downloads it the first time a program uses C++, about 3 MB. **Standard C++** in the Libraries panel lists its headers with examples and links, and can check each of them.
- **C and C++ together** in one program work. Functions of C need `extern "C"` in the header that C++ includes, and Clover says so when it is missing.
- **The included libraries** all work from C++, each with an example in C++. The switch **C | C++** in the Libraries panel follows the open file. [How this is checked](included-libraries.md#included-libraries) [Your own libraries](libraries.md#libraries-in-c) can be in C++ too, such as nlohmann/json or fmt.
- **Notebooks** in C++ are `.cppcnb` files, and those in C are `.ccnb` files. A new notebook asks for its language, and the switch **C | C++** in the notebook toolbar changes it together with the name. Templates, functions and classes with templates go in a **Declarations** cell. [How C++ notebooks differ](ccnb.md#c-notebooks)
- **Exceptions** that nobody catches end the program with their type, their message and the line.
- Completion, the outline, formatting, coverage, the profiler, variables and the visualizer all work. Functions are named with their class, such as `Circle::area`. Functions that the compiler can run by itself (`constexpr`) are not measured, and coroutines only have coverage. The names and namespaces that a standard does not have yet are not offered.

- **Threads** work, with everything around them: `std::jthread`, `std::async`, locks, semaphores, `thread_local` and atomics. They take turns, because a web page has one processor core for a program: whenever a thread waits, sleeps, yields or reads an atomic variable again and again, another one goes on. So threads do not make a calculation faster here, and `hardware_concurrency()` is 1. A deadlock ends the program with a message. Threads that wait for each other need Chrome or Edge 137, Firefox 153, Safari 27 or later.
- `std::stacktrace` names the functions, but not their lines.
- **Time zones** of `<chrono>` come with the official database, so `zoned_time`, `locate_zone` and the leap seconds work without a connection. `current_zone()` is the one of the browser. Dates can also be read from text with `chrono::parse`.
- `<stdbit.h>` and `<stdckdint.h>`, which C++26 takes from C, work in every standard.

Not available on the web: symbolic links, permissions and free space in `<filesystem>`. Files that a program puts in `temp_directory_path()` disappear when it ends. Running C++ needs a browser with WebAssembly exceptions: Chrome or Edge 137, Firefox 131, Safari 18.4 or later.

---

[All pages of the guide](README.md)
