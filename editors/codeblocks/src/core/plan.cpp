#include "plan.h"
#include <map>
#include <regex>
#include <set>
#include <stdexcept>

namespace clover {
namespace {

constexpr std::size_t mostSteps = 512;
constexpr std::size_t mostSource = 8 * 1024 * 1024;

std::vector<std::string> linesOf(const std::string &text) {
    std::vector<std::string> lines;
    std::size_t start = 0;
    for (;;) {
        const std::size_t end = text.find('\n', start);
        lines.push_back(text.substr(start, end == std::string::npos ? end : end - start));
        if (end == std::string::npos) return lines;
        start = end + 1;
    }
}

bool isInclude(const std::string &line) {
    std::size_t at = 0;
    const auto space = [&] {
        while (at < line.size() && (line[at] == ' ' || (line[at] >= '\t' && line[at] <= '\r'))) ++at;
    };
    space();
    if (at == line.size() || line[at++] != '#') return false;
    space();
    if (line.compare(at, 7, "include")) return false;
    at += 7;
    space();
    return at < line.size() && (line[at] == '<' || line[at] == '"');
}

std::string sourceOf(const std::vector<Step> &steps, const std::vector<std::string> &names, bool cpp,
                     bool livesOn) {
    const std::string boundary = "__attribute__((import_module(\"clover\"), import_name(\"cell\"))) void clover_cell(int);";
    std::string prologue = cpp ? "#include <cstdio>\n#include <iostream>\nextern \"C\" " + boundary + "\n"
                               : "#include <stdio.h>\n" + boundary + "\n";
    std::string body = "int main(int argc, char **argv) {\n(void)argc; (void)argv;\n";
    // The latest version of a Declarations cell, in the place of its first.
    std::map<int, std::size_t> declarations;
    std::set<int> emitted;
    for (std::size_t i = 0; i < steps.size(); ++i)
        if (steps[i].kind == CellKind::declarations) declarations[steps[i].id] = i;
    const auto mark = [&](std::size_t index) {
        return std::string(cpp ? "std::cout.flush(); " : "") + "fflush(NULL); clover_cell(" + std::to_string(index) + ");\n";
    };
    std::size_t scopes = 0;
    for (std::size_t i = 0; i < steps.size(); ++i) {
        const Step &step = steps[i];
        body += mark(i);
        if (step.kind == CellKind::declarations) {
            if (emitted.insert(step.id).second) {
                const std::size_t latest = declarations[step.id];
                prologue += "#line 1 \"" + names[latest] + "\"\n" + steps[latest].source + "\n";
            }
            continue;
        }
        const auto line = [&](std::size_t number) {
            return "#line " + std::to_string(number) + " \"" + names[i] + "\"\n";
        };
        // The following steps are inside of this scope, so they see its variables
        // and can declare them again.
        body += "{\n" + line(1);
        std::size_t number = 0;
        for (const std::string &text : linesOf(step.source)) {
            ++number;
            if (isInclude(text)) prologue += line(number) + text + "\n";
            else body += text;
            body += "\n";
        }
        ++scopes;
    }
    const std::string end = std::string(scopes, '}') + "\n";
    // Objects of C++ are destroyed at the end of their scope. If the next cell has
    // them again, the last step ends before, so that nothing of that shows.
    body += cpp && livesOn ? mark(steps.size()) + end : end + mark(steps.size());
    return prologue + body + "return 0;\n}\n";
}

} // namespace

Plan planNotebook(const std::vector<Cell> &cells, int selected, const std::vector<Step> &history, Mode mode,
                  Language language, bool livesOn) {
    const char *nothing = "Select a Code or Declarations cell to run.";
    if (selected >= 0 && (std::size_t(selected) >= cells.size() || cells[std::size_t(selected)].kind == CellKind::markdown))
        throw std::runtime_error(nothing);
    const bool through = mode == Mode::topToBottom;
    Plan plan;
    if (selected >= 0 && !through) plan.steps = history;
    plan.replay = plan.steps.size();
    for (int i = 0; i < int(cells.size()); ++i) {
        const Cell &cell = cells[std::size_t(i)];
        if (cell.kind != CellKind::markdown && (selected < 0 || (through ? i <= selected : i == selected)))
            plan.steps.push_back({cell.id, cell.kind, cell.source});
    }
    if (plan.steps.size() == plan.replay) throw std::runtime_error(nothing);
    std::size_t size = 0;
    for (const Step &step : plan.steps) size += step.source.size();
    if (plan.steps.size() > mostSteps || size > mostSource)
        throw std::runtime_error("Notebook session full. Restart the session or use Run All.");

    std::map<int, int> positions;
    for (int i = 0; i < int(cells.size()); ++i) positions[cells[std::size_t(i)].id] = i;
    std::vector<std::string> names;
    const std::string extension = language == Language::cpp ? ".cpp" : ".c";
    for (std::size_t i = 0; i < plan.steps.size(); ++i) {
        const Step &step = plan.steps[i];
        const auto found = positions.find(step.id);
        const int at = found == positions.end() ? -1 : found->second;
        plan.cells.push_back(at);
        const Cell *cell = at < 0 ? nullptr : &cells[std::size_t(at)];
        names.push_back((cell && cell->source == step.source && cell->kind == step.kind
                             ? "cell-" + std::to_string(at + 1)
                             : "execution-" + std::to_string(i + 1)) +
                        extension);
    }
    plan.source = sourceOf(plan.steps, names, language == Language::cpp, livesOn);
    return plan;
}

bool readsInput(const std::string &code) {
    static const std::regex reading("\\b(scanf|vscanf|fscanf|getchar|getc|fgetc|gets|fgets|getline|getdelim|fread|read|cin|"
                                    "wcin|stdin|scanf_s|gets_s|_getch|getch)\\b");
    return std::regex_search(code, reading);
}

} // namespace clover
