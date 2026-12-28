// Lets tests/core.test.mjs call the parts that have no window. Each answer goes
// to the standard output.
#include "../src/core/json.h"
#include "../src/core/markdown.h"
#include "../src/core/messages.h"
#include "../src/core/notebook.h"
#include "../src/core/plan.h"
#include "../src/core/problems.h"
#include "../src/core/recorder.h"
#include <cstdio>
#include <fstream>
#include <iostream>
#include <iterator>

using namespace clover;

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
    } else if (what == "problems") {
        for (const Problem &problem : readProblems(input))
            std::cout << problem.cell << "|" << problem.file << "|" << problem.line << "|" << problem.column << "|"
                      << int(problem.severity) << "|" << problem.message << "\n";
    }
} catch (const std::exception &error) {
    std::cerr << error.what() << "\n";
    return 1;
}
