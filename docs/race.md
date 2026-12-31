# Race

Open a C or C++ file and choose **Run → Race**. Up to five animals run against each other, and each one is a program.

- At first the open file races against itself with different optimization: `-O0`, `-O2` and `-Os`. Choose another file or level in each line, or add a runner. So you can also find out which of your two ways to sort is faster.
- **Start the race** builds all of them and runs each several times, in turns. The time is the middle one of these runs and leaves out building and loading.
- What you see is slowed down, so that the last one needs seven seconds. The distances are real: an animal that is halfway when another arrives needs twice as long.
- Click a lane to cheer.

Below the track you find the times. A note tells you when the programs don't all print the same, because then they may not do the same work, and when they are too quick to compare.

The programs get the arguments that you set for Run, but no input. A single run has 10 seconds. The times are those of WebAssembly in your browser, so they differ from those of a program on your computer. Notebooks can't race.
