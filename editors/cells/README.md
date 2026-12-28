# Running cells with an installed compiler

The website and the built-in compiler run a notebook in WebAssembly. This folder has what it takes to run one with GCC or Clang instead, for the extensions of other editors. The results must be the same.

## The program

`planNotebook` in [`src/notebook.ts`](../../src/notebook.ts) makes one program of the cells, the same for every compiler. In Free mode, a new cell runs with all the cells before it, from the start:

- Before each cell, the program calls `clover_cell(number)`. What it prints before the mark of the new cell is thrown away.
- Earlier cells get the same input, time and random numbers as the first time, and skip their pauses. So they come to the same results.
- Only a cell that ends well becomes a part of the session. After a crash or `exit()`, the next cell starts where the one before began.

## What is linked in

| File              | Purpose                                                                                                                                                                                                                           |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `clover_cells.c`  | Marks where each cell starts, and hands over charts, pictures and sounds. `-DCLOVER_PLOT`, `-DCLOVER_PICTURE` and `-DCLOVER_SOUND` add the functions of a header, only for notebooks that include it.                             |
| `clover_clocks.c` | Remembers the time and random numbers. `clockArguments` in `arguments.ts` has the options that the linker needs. Apple's linker can't do it and needs none: a program there prefers its own functions, which have the real names. |

Both are compiled once, with the C compiler, and kept. If linking fails because of `clover_clocks.c`, for example with an unusual linker, leave it out: everything else works without it.

`compileArguments` has the options for the notebook itself. The headers of [clover-libraries](https://github.com/clover-notebook/clover-libraries) come with `-idirafter`, so that ones that are installed win.

## Messages

The program writes messages into its normal output, so that they stay in order:

```
ESC ] token ; name ; value ; value … BEL
```

- The token comes from the editor in the variable `CLOVER_CELLS`. It is random and new for each run, so nothing that a program prints can be taken for a message.
- Texts are in hexadecimal, or `-` for `NULL`. Numbers are decimal. Pixels, samples and the values of a heatmap are in base64.
- `cell` comes on both streams. All others only come on the standard output: `chart`, `point`, `bar`, `sample`, `bins`, `heatmap`, `picture` and `sound`. Their values are the parameters of the function.
- When one stream reaches a `cell`, wait until the other one does too. Otherwise an error can show below the cell after it. A stream that ended counts as arrived.

## Variables

| Variable           | Meaning                                                                           |
| ------------------ | --------------------------------------------------------------------------------- |
| `CLOVER_CELLS`     | The token                                                                         |
| `CLOVER_EARLIER`   | How many cells ran before. Those skip their pauses.                               |
| `CLOVER_TIMES`     | A file with what earlier cells were told: 16 bytes for each answer                |
| `CLOVER_NEW_TIMES` | Where the program writes the new answers. Add them to the others if it ends well. |

## Input

Send the lines that earlier cells read first. Then ask for a line when the program waits for one. Linux can tell (`/proc/<pid>/syscall`). Elsewhere, a program whose code reads input and that is silent for 0.4 seconds is taken to wait.

## Limits

- On macOS, the clocks and `std::random_device` of the C++ library are not remembered. On Windows, only `Sleep` is skipped, and not `std::this_thread::sleep_for`. `getrandom` and `/dev/urandom` are new each time everywhere.
- Clang for Visual Studio has no `--wrap`, so time and random numbers are new for each cell there.
- What a cell does outside the program, such as writing a file, happens again with each new cell. **Top to bottom** order doesn't change that.

[`tests/installed-compilers.test.ts`](../../tests/installed-compilers.test.ts) runs notebooks with every compiler that it finds.
