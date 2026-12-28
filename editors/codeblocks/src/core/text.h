// Turns the bytes of a program into text that can be shown and saved.
#pragma once
#include <string>

namespace clover {

/** Text comes in pieces, which can end inside of a character. */
class TextReader {
public:
    /** UTF-8 with \n at the end of lines. Other bytes become U+FFFD. */
    std::string read(const std::string &bytes, bool end = false);

private:
    std::string waiting;
};

} // namespace clover
