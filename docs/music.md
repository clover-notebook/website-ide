# Hear your program

Open a C or C++ file and choose **Run → Hear your program**. A copy of your program runs, and then every function plays its note whenever it is called.

- Each function has a note and a color of its own. A call inside of another call sounds a step higher, so a recursion climbs up and comes back down. A note lasts until its function returns.
- `main` is the low tone below everything.
- Loops that call a function make a rhythm, and different algorithms sound different. Try two ways to sort.

**Play** starts it, and **Speed** says how many calls you hear in a second. Drag the notes or the line below them to go to another place. A click on a function leaves it out, and pointing at one lets its notes stand out. **Save as sound** makes a WAV file of the whole piece.

Only functions in the open file play, and only their first 4,000 calls. The program gets no input, and it has 10 seconds. Code with `#if` can't be read for this, as in the profiler, and notebooks can't be played yet.
