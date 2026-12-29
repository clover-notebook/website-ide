// Reads the messages of GCC and Clang.
#pragma once
#include <string>
#include <vector>

namespace clover {

struct Problem {
    enum class Severity { error, warning, note };
    // The cell from 0, or -1 for a file.
    int cell = -1;
    std::string file;
    int line = 0;
    // Counted in bytes, from 1.
    int column = 0;
    Severity severity = Severity::error;
    std::string message;
};

/** The problem that one line of the output names, if it does. */
bool readProblem(const std::string &line, Problem &problem);
std::vector<Problem> readProblems(const std::string &text);
/** Adds what to do about code that can only be outside of a function. */
std::string explainCells(const std::string &text);

} // namespace clover
