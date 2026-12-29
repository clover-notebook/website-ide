#include "text.h"

namespace clover {

namespace {

/** How many bytes the character has, 0 for a wrong one, -1 if it isn't complete. */
int lengthOf(const std::string &text, std::size_t at) {
    const auto byte = [&](std::size_t i) { return static_cast<unsigned char>(text[at + i]); };
    const unsigned char first = byte(0);
    if (first < 0x80) return 1;
    const int length = first >= 0xc2 && first < 0xe0 ? 2 : first >= 0xe0 && first < 0xf0 ? 3 : first >= 0xf0 && first < 0xf5 ? 4 : 0;
    for (int i = 1; i < length; ++i) {
        if (at + i >= text.size()) return -1;
        // Overlong forms, halves of UTF-16 and what is beyond Unicode
        const unsigned char low = i > 1 ? 0x80 : first == 0xe0 ? 0xa0 : first == 0xf0 ? 0x90 : 0x80;
        const unsigned char high = i > 1 ? 0xbf : first == 0xed ? 0x9f : first == 0xf4 ? 0x8f : 0xbf;
        if (byte(i) < low || byte(i) > high) return 0;
    }
    return length;
}

} // namespace

std::string TextReader::read(const std::string &bytes, bool end) {
    waiting += bytes;
    std::string text;
    std::size_t at = 0;
    while (at < waiting.size()) {
        if (waiting[at] == '\r') {
            if (at + 1 == waiting.size() && !end) break;
            if (at + 1 < waiting.size() && waiting[at + 1] == '\n') {
                ++at;
                continue;
            }
        }
        const int length = lengthOf(waiting, at);
        if (length < 0 && !end) break;
        if (length > 0) {
            text.append(waiting, at, std::size_t(length));
            at += std::size_t(length);
        } else {
            text += "\xef\xbf\xbd";
            ++at;
        }
    }
    waiting.erase(0, at);
    return text;
}

} // namespace clover
