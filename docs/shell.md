# Shell

**Run → Shell** opens a small shell. Every program of your workspace is a command there: `primes.c` runs with `primes`, and words after it are its arguments. It is built first when its code changed.

```
primes 30 | bars
primes 1000 > primes.txt
sum < primes.txt
grep -n TODO src/*.c | sort | head
```

- `a | b` gives the output of one command to the next one. The first ends before the second starts, so a program that never ends can't be the first.
- `a > file` writes the output into a file, `a >> file` adds it at the end, and `a < file` reads the input from one. `2>&1` sends the messages about mistakes along with the output.
- `a && b` runs `b` only if `a` worked, `a || b` only if it didn't, and `a ; b` always. `$?` is how the last command ended.
- `*` and `?` stand for parts of file names, and quotes keep a text together.
- These tools are there too: `cat`, `echo`, `grep`, `head`, `ls`, `say`, `seq`, `sort`, `tail`, `tree`, `uniq` and `wc`. `time` before a command says how long it took, `help` lists everything and `clear` empties the screen. A program of yours with such a name starts with `./` before it.

New and changed files are only in the shell at first. **Keep in the project** puts them into your workspace.

Tab completes names, and the up arrow brings back earlier lines. Ctrl+C stops a command, Ctrl+D ends its input and Ctrl+L empties the screen. Charts, pictures, sounds and windows of programs show between the lines. Notebooks can't be started here.
