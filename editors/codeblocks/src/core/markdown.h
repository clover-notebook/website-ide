// Text cells as simple HTML, for the HTML view of wxWidgets, which knows no CSS.
#pragma once
#include <string>

namespace clover {

/** Colors such as #rrggbb. */
struct MarkdownColors {
    std::string text, background, link, code, line;
};
std::string markdownToHtml(const std::string &markdown, const MarkdownColors &colors);

} // namespace clover
