#include "problems.h"
#include <regex>
#include <sstream>

namespace clover {

bool readProblem(const std::string &line, Problem &problem) {
    static const std::regex form("^(.+?):(\\d+)(?::(\\d+))?: (?:fatal )?(error|warning|note): (.*)$");
    static const std::regex cell("^cell-(\\d+)\\.(?:c|cpp)$");
    // Regular expressions of the standard library need a stack for long lines.
    if (line.size() > 4000) return false;
    std::smatch parts;
    if (!std::regex_match(line, parts, form)) return false;
    problem.file = parts[1];
    problem.line = std::atoi(parts[2].str().c_str());
    problem.column = parts[3].matched ? std::atoi(parts[3].str().c_str()) : 1;
    problem.severity = parts[4] == "error"     ? Problem::Severity::error
                       : parts[4] == "warning" ? Problem::Severity::warning
                                               : Problem::Severity::note;
    problem.message = parts[5];
    std::smatch number;
    problem.cell = std::regex_match(problem.file, number, cell) ? std::atoi(number[1].str().c_str()) - 1 : -1;
    return true;
}

std::vector<Problem> readProblems(const std::string &text) {
    std::vector<Problem> result;
    std::istringstream lines(text);
    Problem problem;
    for (std::string line; std::getline(lines, line);) {
        if (!line.empty() && line.back() == '\r') line.pop_back();
        if (readProblem(line, problem)) result.push_back(problem);
    }
    return result;
}

std::string explainCells(const std::string &text) {
    // The first ones are how Clang says it, the others how GCC does. GCC accepts
    // functions in functions in C, so there it only complains in C++.
    static const std::regex outside("function definition is not allowed here|(templates|namespaces) can only be |"
                                    "templates cannot be declared inside of a local class|"
                                    "a function-definition is not allowed here|a template declaration cannot appear at block scope|"
                                    "namespace.{1,3} definition is not allowed here");
    for (const Problem &problem : readProblems(text))
        if (problem.cell >= 0 && std::regex_search(problem.message, outside))
            return text + (text.empty() || text.back() == '\n' ? "" : "\n") +
                   "A code cell runs inside main. Put functions, templates and namespaces in a Declarations cell.\n";
    return text;
}

} // namespace clover
