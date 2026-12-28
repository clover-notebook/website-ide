// Runs the cells of one notebook: builds the program, starts it and collects
// what every cell shows. editors/cells describes how a program and this talk.
#pragma once
#include "../core/streams.h"
#include "../core/plan.h"
#include "../core/problems.h"
#include "../core/recorder.h"
#include "../core/text.h"
#include "process.h"
#include "toolchain.h"

namespace clover {

/** Gets what happens during a run. Cells are named by their id. */
class RunListener {
public:
    virtual ~RunListener() = default;
    virtual void cellStarts(int id) = 0;
    virtual void outputChanged(int id, std::shared_ptr<const Output> output) = 0;
    /** The program waits for a line, or goes on. */
    virtual void waitsForInput(bool waits) = 0;
    /** What the compiler says. The cells of the problems are positions in `ids`. */
    virtual void problemsFound(const std::vector<Problem> &problems, const std::vector<int> &ids) = 0;
    /** `ids` are the cells that ran to their end. */
    virtual void runEnds(const std::vector<int> &ids) = 0;
};

class Runner {
public:
    explicit Runner(RunListener &listener);
    ~Runner();

    enum class State { idle, building, running, waiting };
    State state() const { return now; }

    /** Runs one cell, or all with -1. Throws std::runtime_error if that can't start. */
    void run(const wxString &file, const Notebook &notebook, int selected);
    void stop();
    /** Answers with a line, or with the end of the input. */
    /** Whether the program waited for it. */
    bool answer(const std::optional<std::string> &line);
    /** Starts over: the next cell knows nothing of the ones before. */
    void restart();
    /** Whether cells ran that the next one builds upon. */
    bool hasSession() const { return !steps.empty(); }

private:
    using Trace = std::vector<std::optional<std::string>>;
    struct Command {
        wxString line;
        // Made once and used by the next runs too.
        wxString keeps;
    };

    /** With all functions of our headers, or only what the code names. */
    void prepare(bool everything, bool clocks);
    void nextCommand();
    void commandEnds(int status);
    void buildFails(const std::string &text);
    void launch();
    void programEnds(int status);

    bool isNew(int step) const;
    void hear(const char *data, std::size_t size, bool error);
    void show(const std::string &text, bool error);
    void receive(const Message &message);
    void enter(int step);
    void fail(const std::string &message);
    /** Tells the listener about the output of the current cell. */
    void flush();
    void finishCell();
    void look();
    void note(const std::string &text);
    void finish(bool good);

    RunListener &listener;
    State now = State::idle;
    // The session: what ran before, and what it read.
    std::vector<Step> steps;
    std::vector<Trace> traces;
    // The time and random numbers that it was told, for clover_clocks.c.
    std::string times;

    // The run
    wxString file, folder;
    Language language = Language::c;
    bool free = true, reads = false, stopped = false, retried = false, repeats = true;
    std::vector<int> ids;
    Plan plan;
    std::unique_ptr<Toolchain> toolchain;
    std::vector<Command> commands;
    std::size_t command = 0;
    std::string said;
    wxString program;
    std::unique_ptr<Process> process;
    std::unique_ptr<CellStreams> streams;
    TextReader outputText, errorText;
    ChartRecorder charts;
    int step = -1, place = -1;
    std::size_t written = 0;
    std::string failure;
    std::vector<Trace> heard;
    Output shown;
    std::vector<int> finished;
    bool changed = false;
    wxLongLong lastSign;
    wxTimer timer;
};

} // namespace clover
