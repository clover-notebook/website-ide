// Turns the cells of a notebook into one program, with the same text that
// Clover Notebook makes (planNotebook in src/notebook.ts). Change both together:
// tests/plan.test.mjs compares them.
#pragma once
#include "notebook.h"

namespace clover {

/** A cell as it ran. What happens to the cell later doesn't change it. */
struct Step {
    int id;
    CellKind kind;
    std::string source;
};
struct Plan {
    std::vector<Step> steps;
    // Where the cell of each step is now, or -1 for a deleted one.
    std::vector<int> cells;
    // How many of them ran before. Their output is not shown again.
    std::size_t replay = 0;
    std::string source;
};

/** `selected` is the cell to run, or -1 for all. Throws std::runtime_error. */
Plan planNotebook(const std::vector<Cell> &cells, int selected, const std::vector<Step> &history, Mode mode,
                  Language language, bool livesOn);

/** Whether code seems to read what the user types. */
bool readsInput(const std::string &code);

} // namespace clover
