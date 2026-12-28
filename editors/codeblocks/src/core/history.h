// Undo and Redo of a whole notebook. Cells that didn't change are shared
// between its steps, so many steps need little memory.
#pragma once
#include "notebook.h"

namespace clover {

/** Marks the outputs that an edit made old, as Clover Notebook does. */
void markStale(const Notebook &before, Notebook &now);

class History {
public:
    /** Before an edit. Letters typed after each other in one cell are one step. */
    void remember(const Notebook &notebook, int active);
    void rememberTyping(const Notebook &notebook, int active, bool startsStep, long now);
    bool canUndo() const { return !past.empty(); }
    bool canRedo() const { return !future.empty(); }
    /** Changes the notebook, and returns the cell that was active. */
    int undo(Notebook &notebook, int active);
    int redo(Notebook &notebook, int active);
    void clear();

private:
    struct Kept {
        int id;
        CellKind kind;
        std::shared_ptr<const std::string> source;
        std::shared_ptr<const Output> output;
    };
    struct Moment {
        std::vector<Kept> cells;
        Mode mode;
        int active;
    };
    Moment take(const Notebook &notebook, int active);
    int go(std::vector<Moment> &from, std::vector<Moment> &to, Notebook &notebook, int active);

    std::vector<Moment> past, future;
    // The last moment, whose texts the next one can share.
    std::vector<Kept> last;
    int typedIn = 0;
    long typedAt = 0;
};

} // namespace clover
