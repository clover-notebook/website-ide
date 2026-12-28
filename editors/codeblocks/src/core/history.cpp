#include "history.h"
#include <algorithm>
#include <map>

namespace clover {

namespace {
constexpr std::size_t mostSteps = 300;
constexpr long pause = 1500;

void makeStale(Cell &cell) {
    if (!cell.output || cell.output->stale) return;
    auto old = std::make_shared<Output>(*cell.output);
    old->stale = true;
    cell.output = old;
}
} // namespace

void markStale(const Notebook &before, Notebook &now) {
    if (now.mode == Mode::topToBottom) {
        // Everything after the first change can come out differently.
        std::vector<const Cell *> steps;
        for (const Cell &cell : before.cells)
            if (cell.kind != CellKind::markdown) steps.push_back(&cell);
        std::size_t step = 0;
        bool changed = false;
        for (Cell &cell : now.cells) {
            if (!changed && cell.kind != CellKind::markdown) {
                const Cell *old = step < steps.size() ? steps[step] : nullptr;
                ++step;
                changed = !old || old->id != cell.id || old->kind != cell.kind || old->source != cell.source;
            }
            if (changed) makeStale(cell);
        }
        return;
    }
    std::map<int, const Cell *> byId;
    for (const Cell &cell : before.cells) byId[cell.id] = &cell;
    for (Cell &cell : now.cells) {
        const auto old = byId.find(cell.id);
        if (old != byId.end() && old->second->source != cell.source) makeStale(cell);
    }
}

History::Moment History::take(const Notebook &notebook, int active) {
    std::map<int, const Kept *> known;
    for (const Kept &kept : last) known[kept.id] = &kept;
    Moment moment{{}, notebook.mode, active};
    for (const Cell &cell : notebook.cells) {
        const auto old = known.find(cell.id);
        const bool same = old != known.end() && *old->second->source == cell.source;
        moment.cells.push_back({cell.id, cell.kind,
                                same ? old->second->source : std::make_shared<const std::string>(cell.source),
                                cell.output});
    }
    last = moment.cells;
    return moment;
}

void History::remember(const Notebook &notebook, int active) {
    past.push_back(take(notebook, active));
    if (past.size() > mostSteps) past.erase(past.begin());
    future.clear();
    typedIn = 0;
}

void History::rememberTyping(const Notebook &notebook, int active, bool startsStep, long now) {
    const bool goesOn = !startsStep && typedIn == active && now - typedAt < pause;
    if (!goesOn) remember(notebook, active);
    typedIn = startsStep ? 0 : active;
    typedAt = now;
}

int History::go(std::vector<Moment> &from, std::vector<Moment> &to, Notebook &notebook, int active) {
    to.push_back(take(notebook, active));
    const Moment moment = std::move(from.back());
    from.pop_back();
    const Notebook before = notebook;
    std::map<int, const Cell *> known;
    for (const Cell &cell : before.cells) known[cell.id] = &cell;
    notebook.mode = moment.mode;
    notebook.cells.clear();
    for (const Kept &kept : moment.cells) {
        // An output is not an edit: one that is there stays.
        const auto cell = known.find(kept.id);
        notebook.cells.push_back({kept.id, kept.kind, *kept.source, cell != known.end() ? cell->second->output : kept.output});
    }
    markStale(before, notebook);
    typedIn = 0;
    return moment.active;
}

int History::undo(Notebook &notebook, int active) { return go(past, future, notebook, active); }
int History::redo(Notebook &notebook, int active) { return go(future, past, notebook, active); }

void History::clear() {
    past.clear();
    future.clear();
    typedIn = 0;
}

} // namespace clover
