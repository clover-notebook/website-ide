# Find out what your program does

| You want to                            | Use                                                                   |
| -------------------------------------- | --------------------------------------------------------------------- |
| Stop at a line and look around         | [Debugger](#debugger)                                                 |
| Catch mistakes with memory and numbers | [Run with checks](#run-with-checks)                                   |
| Go back and forth through a run        | [Execution visualizer](#execution-visualizer)                         |
| Watch values after each run            | [Variables and expression watches](#variables-and-expression-watches) |
| See which lines never ran              | [Code coverage](#code-coverage)                                       |
| Find what takes the time               | [Execution profiler](#execution-profiler)                             |

## Debugger

Click beside the number of a line to set a breakpoint, then start the program with the bug beside **Run**, or Ctrl+F8. It stops before that line, and the **Debugger** panel shows:

- **Variables** — with their values. Open structures, unions, arrays and pointers to look inside, for example to follow a linked list. In C++, containers such as `std::vector` and `std::map` show what they hold, and a pointer to a base class shows the object that is really there. What changed since the last step is highlighted.
- **Watches** — expressions of your own, such as `list->size * 2`. They can use variables, casts and every operator that changes nothing, but they can't call functions.
- **Call stack** — which function called which, for each thread. Choose one to see its variables and its line.
- **Breakpoints** — of all files. The pen adds a condition such as `i == 10`, so that the program only stops there when it is true. Right-click beside a line does the same.

| Key      | What it does                                                        |
| -------- | ------------------------------------------------------------------- |
| Ctrl+F8  | Start the debugger. Without a breakpoint it stops at the first line |
| F9       | Add or remove a breakpoint on the current line                      |
| F8       | Continue to the next breakpoint                                     |
| F10      | Step over: go to the next line of this function                     |
| F7       | Step into the function that the line calls                          |
| Shift+F7 | Step out: finish this function                                      |
| Shift+F8 | Stop the program                                                    |

**Pause** stops a program that is running, such as one in an endless loop. If a program crashes, the debugger shows the line and the variables at that moment.

It works with C and C++ files, also with several files and with threads. Notebooks have no debugger yet. Programs are built without optimization for it, and the settings of **Run with checks** don't apply. Libraries run without stopping. Values can be looked at, not changed. Breakpoints are kept in this browser, not in your files. **Pause** needs a browser with JSPI, such as Chrome 137, Firefox 153 or Safari 27.

## Run with checks

The shield beside **Run** turns checks on. A program then stops at its first mistake with memory or numbers, and Problems shows the line, the calls that led there, and where the memory was allocated or freed. Without checks, such a program often seems to work.

It finds:

- reads and writes outside of arrays, variables and memory from `malloc` or `new`, also in functions such as `strcpy`, `sprintf`, `scanf` and `fgets`
- memory that is used after `free`, freed twice, or freed with an address that `malloc` did not return
- variables that are used after the end of their block, and elements that a `std::vector` does not have
- null pointers
- signed integers that overflow, division by zero, shifts by too many bits, and conversions from `double` that don't fit
- functions that end without the value they should return, in C++
- memory that was never freed, once a program has ended. A notebook keeps its memory for the next cell, so it doesn't tell.

It works in C, C++ and notebooks. Programs calculate somewhat slower with checks and are built without optimization. Those that allocate very often are much slower. It does not find variables that are read before they have a value, although memory from `malloc` is filled with `0xBE` so that this shows. Your own libraries and the ones of Clover Notebook run without checks, except for what they do with memory from `malloc` through the C library.

## Execution visualizer

- **Visualize execution** — Open the arrow beside Run and choose **Visualize execution** for a C or C++ file or **Visualize all cells** for a notebook. [Try the factorial example](#execution-visualizer).

Paste this into a C file and choose **Run → Visualize execution**. Step through the loop, then click different calls to `factorial` in the call stack. Each one has its own `n`. Watch the return values as the stack shrinks and the array changes to `{2, 6, 24}`.

```c
int factorial(int n) {
    if (n <= 1) return 1;
    return n * factorial(n - 1);
}

int main(void) {
    int a[] = {2, 3, 4};
    for (int i = 0; i < 3; i++)
        a[i] = factorial(a[i]);
    return 0;
}
```

CLOVER compiles a temporary copy in your browser. Answer input prompts in Terminal as usual. When execution finishes, play the recording, drag the timeline, or step in either direction. The editor highlights the recorded line while the source matches. **After** shows values after the statement. **Loop** marks entry to the loop body. Suspended calls and returning functions show their last observed values. Notebook visualization starts fresh in document order and leaves the current session and cell outputs intact. The recording lives in memory until the next run or reload.

This teaching view covers common C examples in the active file or notebook. It samples up to 16 initialized numeric locals and parameters per step, including the first 12 elements of initialized one-dimensional numeric arrays. Initialize inputs before `scanf` to make them visible. Pointers, structures, globals, library internals, and code in other files are outside the view. Complex declarations, macros and switch bodies can be skipped. Use ordinary Run for unsupported syntax, conditional compilation, or `goto`.

The visualizer accepts up to 128 KiB of C source and limits the added instrumentation to 512 KiB. It shows the 12 innermost calls and records up to 1,500 steps or 64,000 values. A notice flags truncated recordings. The program can still finish and print its output.

## Variables and expression watches

Click the eye in the left rail. Enable **Capture on Run**, then run a file or a cell. Pin a variable or enter an expression such as `sum / n`, `a[i] + 1` or `count >= 5`. Adding a watch enables capture for this document. Changed values show the previous and current result.

- A successful normal run refreshes the panel from the scope at the end of the last requested notebook step or immediately before returning from `main`. Free mode follows actual execution order. Restarting clears values. Expressions and captures are local to the current tab and close with it.
- Up to 64 visible initialized numeric variables and 32 elements per initialized one-dimensional array are displayed. Pointers, structures and volatile data are skipped. Initialize variables explicitly before using `scanf` to make them eligible.
- Expressions read captured values only. Decimal numbers, parentheses, arithmetic, comparisons and array subscripts are supported. Integer operations use arbitrary precision with division toward zero. Mixed arithmetic uses floating point. The evaluator does not model C casts or fixed-width overflow. Calls and assignments are rejected.
- Capture uses a private instrumented build with the same source-size limit as coverage. For unsupported sources, including local macro definitions and `goto`, Clover skips capture and runs the original source. Disabling capture leaves ordinary runs unchanged.

## Code coverage

Choose **Run → Run with coverage** for a C file or notebook. The report measures the active source only. It counts function entries, declarations and executable statements, and true/false outcomes for `if`, `while`, `do` and conditional `for` loops. Switch arms count through their statements. Short-circuit operands and ternaries have no separate outcome counters.

Green means reached, red means missed and amber indicates a missing outcome or statement. The line count is the largest hit count on that line. A loop condition usually runs once more than its body. Click a row to jump, filter for gaps, or switch panels to hide the overlay.

Analysis runs a private build in document order without replacing notebook outputs or Free mode history. Ordinary Run stays uninstrumented unless variable capture is enabled. Analysis supports up to 128 KiB of parseable C without conditional compilation. The counter totals are independent of playback limits.

## Execution profiler

Choose **Run → Profile execution**. Click a function to visit its source. Sort by calls, self time (excluding measured callees) or inclusive time (including them). Recursive intervals can overlap in the inclusive column. The share bar uses self time only. The notebook wrapper appears as **Notebook**.

These are instrumented wall-clock measurements in the browser. Input and frame waits are excluded. The code coverage source and session limits apply. Time in library functions and other translation units is attributed to the measured caller. Browser clock resolution and probe overhead can dominate very small functions. A value below one observable clock tick is shown as **< tick**.

---

[All pages of the guide](README.md)
