// Lets tests/core.test.mjs call the parts that have no window. Each answer goes
// to the standard output.
#include "../src/core/chart.h"
#include "../src/core/history.h"
#include "../src/core/json.h"
#include "../src/core/markdown.h"
#include "../src/core/messages.h"
#include "../src/core/notebook.h"
#include "../src/core/plan.h"
#include "../src/core/problems.h"
#include "../src/core/recorder.h"
#include "../src/core/streams.h"
#include "../src/core/text.h"
#include <cstdio>
#include <fstream>
#include <iostream>
#include <iterator>
#include <sstream>

using namespace clover;

namespace {

void printRange(const char *name, Range range) {
    std::cout << name << " " << numberText(range.from) << " " << numberText(range.to) << "\n";
}

/** Everything that decides how a chart looks, and what it says in some places. */
void printChart(const Chart &chart, const std::vector<bool> &hidden) {
    const ChartView view = measure(chart, hidden);
    std::cout << "active";
    for (int i : view.active) std::cout << " " << i;
    std::cout << "\n";
    printRange("x", view.x);
    printRange("y", view.y);
    for (const Bin &bin : view.bins) {
        printRange("bin", {bin.from, bin.to});
        for (int count : bin.counts) std::cout << count << "\n";
    }
    for (double n : ticks(view.x, 9)) std::cout << "tick " << pretty(n) << "\n";
    for (double n : ticks(view.y, 5)) std::cout << "tick " << pretty(n) << "\n";
    for (int y = 10; y < 280; y += 53)
        for (int x = 40; x < 640; x += 37) {
            Reading reading;
            if (!readAt(chart, view, 640, 280, x, y, reading)) continue;
            std::cout << x << " " << y << " " << reading.title << " " << reading.slot << "\n";
            for (const auto &[name, value] : reading.rows) std::cout << name << " = " << value << "\n";
        }
}

} // namespace

int main(int argc, char **argv) try {
#ifdef _WIN32
    std::ios::sync_with_stdio(false);
#endif
    const std::string what = argc > 1 ? argv[1] : "";
    std::string input((std::istreambuf_iterator<char>(std::cin)), {});
    const Language language = argc > 2 && std::string(argv[2]) == "c++" ? Language::cpp : Language::c;
    if (what == "format") {
        std::cout << writeNotebook(readNotebook(input, language));
    } else if (what == "numbers") {
        const Json numbers = Json::parse(input);
        for (const Json &number : numbers.items()) std::cout << numberText(number.number()) << "\n";
    } else if (what == "plan") {
        // selected, mode, livesOn, then the cells that ran before
        const Notebook notebook = readNotebook(input, language);
        std::vector<Step> history;
        for (int i = 6; i < argc; ++i) {
            const Cell &cell = notebook.cells.at(std::stoul(argv[i]));
            history.push_back({cell.id, cell.kind, cell.source});
        }
        std::vector<Cell> cells = notebook.cells;
        // As if this one was edited after it ran.
        if (!history.empty()) cells[std::stoul(argv[6])].source += "// edited";
        std::cout << planNotebook(cells, std::stoi(argv[3]), history,
                                  std::string(argv[4]) == "free" ? Mode::free : Mode::topToBottom, language,
                                  std::string(argv[5]) == "true")
                         .source;
    } else if (what == "markdown") {
        std::cout << markdownToHtml(input, {"#000000", "#ffffff", "#0000ff", "#eeeeee", "#cccccc"});
    } else if (what == "output") {
        // What a program printed, in pieces of a few bytes, as the output of a cell
        Notebook notebook;
        Output output;
        ChartRecorder charts;
        MessageReader reader(
            argv[3], [&](const std::string &text) { output.text += text; },
            [&](const Message &message) {
                if (message.name == "sound") output.text += "[" + std::to_string(readSound(message).wav.size()) + "]";
                else if (message.name == "picture") output.text += "[" + std::to_string(readPixels(message).bytes.size()) + "]";
                else charts.receive(message);
            });
        for (std::size_t at = 0; at < input.size(); at += 7) reader.read(input.data() + at, std::min<std::size_t>(7, input.size() - at));
        reader.end();
        charts.take(output);
        notebook.cells.push_back({newId(), CellKind::code, "", std::make_shared<Output>(output)});
        std::cout << writeNotebook(notebook);
    } else if (what == "charts") {
        // The series to hide
        std::vector<bool> hidden;
        for (int i = 3; i < argc; ++i) hidden.push_back(std::string(argv[i]) == "1");
        for (const Cell &cell : readNotebook(input, language).cells)
            if (cell.output)
                for (const Chart &chart : cell.output->charts) {
                    std::vector<bool> own = hidden;
                    own.resize(seriesNames(chart).size());
                    printChart(chart, own);
                }
    } else if (what == "text") {
        // In pieces of one byte
        TextReader reader;
        for (char byte : input) std::cout << reader.read(std::string(1, byte));
        std::cout << reader.read("", true);
    } else if (what == "streams") {
        // Lines of a number for the stream, 1 or 2, and what comes from it
        CellStreams streams(argv[3], {[](int step) { std::cout << "[" << step << "]"; },
                                      [](const std::string &text, bool error) { std::cout << (error ? "!" : "") << text; },
                                      [](const Message &message) { std::cout << "<" << message.name << ">"; }});
        std::istringstream lines(input);
        for (std::string line; std::getline(lines, line);) {
            streams.read(line.data() + 1, line.size() - 1, line[0] == '2');
            std::cout << "|";
        }
        streams.end();
    } else if (what == "history") {
        // Changes the first cell as told, and says what it has after each step.
        Notebook notebook = readNotebook(input, language);
        History history;
        int active = notebook.cells[0].id;
        long now = 0;
        for (int i = 3; i < argc; ++i) {
            const std::string step = argv[i];
            if (step == "undo" && history.canUndo()) active = history.undo(notebook, active);
            else if (step == "redo" && history.canRedo()) active = history.redo(notebook, active);
            else if (step == "remove") {
                history.remember(notebook, active);
                notebook.cells.erase(notebook.cells.begin());
            } else if (step == "wait") now += 10000;
            else if (step != "undo" && step != "redo") {
                history.rememberTyping(notebook, active, false, now += 10);
                notebook.cells[0].source += step;
            }
            std::cout << notebook.cells.size() << ":" << notebook.cells[0].source << (history.canUndo() ? " u" : "")
                      << (history.canRedo() ? " r" : "") << "\n";
        }
    } else if (what == "explain") {
        std::cout << explainCells(input);
    } else if (what == "problems") {
        for (const Problem &problem : readProblems(input))
            std::cout << problem.cell << "|" << problem.file << "|" << problem.line << "|" << problem.column << "|"
                      << int(problem.severity) << "|" << problem.message << "\n";
    }
} catch (const std::exception &error) {
    std::cerr << error.what() << "\n";
    return 1;
}
