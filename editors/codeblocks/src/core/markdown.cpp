#include "markdown.h"
#include <cctype>
#include <vector>

namespace clover {
namespace {

using Lines = std::vector<std::string>;

std::string escaped(const std::string &text) {
    std::string result;
    for (const char c : text) {
        switch (c) {
        case '&': result += "&amp;"; break;
        case '<': result += "&lt;"; break;
        case '>': result += "&gt;"; break;
        case '"': result += "&quot;"; break;
        default: result += c;
        }
    }
    return result;
}
std::string trimmed(const std::string &text) {
    const std::size_t from = text.find_first_not_of(" \t\r");
    if (from == std::string::npos) return "";
    return text.substr(from, text.find_last_not_of(" \t\r") - from + 1);
}
std::size_t indentOf(const std::string &line) {
    std::size_t width = 0;
    for (const char c : line) {
        if (c == ' ') ++width;
        else if (c == '\t') width += 4;
        else break;
    }
    return width;
}
std::string withoutIndent(const std::string &line, std::size_t width) {
    std::size_t at = 0;
    while (at < line.size() && at < width && line[at] == ' ') ++at;
    if (at < line.size() && at < width && line[at] == '\t') ++at;
    return line.substr(at);
}

struct Item {
    bool ordered = false;
    // Where the text of the item starts
    std::size_t content = 0;
    std::string number;
};
bool readItem(const std::string &line, Item &item) {
    std::size_t at = line.find_first_not_of(" \t");
    if (at == std::string::npos) return false;
    const std::size_t start = at;
    if (line[at] == '-' || line[at] == '*' || line[at] == '+') {
        item.ordered = false;
        ++at;
    } else {
        while (at < line.size() && std::isdigit(static_cast<unsigned char>(line[at])) && at - start < 9) ++at;
        if (at == start || at == line.size() || (line[at] != '.' && line[at] != ')')) return false;
        item.number = line.substr(start, at - start);
        item.ordered = true;
        ++at;
    }
    if (at < line.size() && line[at] != ' ' && line[at] != '\t') return false;
    item.content = at + 1;
    return true;
}
bool isRule(const std::string &line) {
    const std::string text = trimmed(line);
    if (text.empty() || (text[0] != '-' && text[0] != '*' && text[0] != '_')) return false;
    int count = 0;
    for (const char c : text) {
        if (c == text[0]) ++count;
        else if (c != ' ' && c != '\t') return false;
    }
    return count >= 3;
}
std::size_t headingLevel(const std::string &line) {
    const std::string text = trimmed(line);
    const std::size_t level = text.find_first_not_of('#');
    if (text.empty() || text[0] != '#') return 0;
    if (level == std::string::npos) return text.size() <= 6 ? text.size() : 0;
    return level <= 6 && text[level] == ' ' ? level : 0;
}
bool isFence(const std::string &line, std::string &mark) {
    const std::string text = trimmed(line);
    if (text.compare(0, 3, "```") && text.compare(0, 3, "~~~")) return false;
    mark = text.substr(0, text.find_first_not_of(text[0]));
    return true;
}
Lines cellsOf(const std::string &line) {
    std::string text = trimmed(line);
    if (!text.empty() && text[0] == '|') text.erase(0, 1);
    if (!text.empty() && text.back() == '|' && (text.size() < 2 || text[text.size() - 2] != '\\')) text.pop_back();
    Lines cells(1);
    for (std::size_t i = 0; i < text.size(); ++i) {
        if (text[i] == '\\' && i + 1 < text.size() && text[i + 1] == '|') cells.back() += text[++i];
        else if (text[i] == '|') cells.emplace_back();
        else cells.back() += text[i];
    }
    return cells;
}
bool isTableRule(const std::string &line) {
    const std::string text = trimmed(line);
    return text.find('-') != std::string::npos && text.find('|') != std::string::npos &&
           text.find_first_not_of("|-: \t") == std::string::npos;
}

class Writer {
public:
    explicit Writer(const MarkdownColors &colors) : colors(colors) {}

    std::string blocks(const Lines &lines, bool tight = false, int depth = 0) {
        std::string html;
        if (depth > 20) return html;
        for (std::size_t i = 0; i < lines.size();) {
            const std::string &line = lines[i];
            std::string fence;
            Item item;
            if (trimmed(line).empty()) {
                ++i;
            } else if (isFence(line, fence)) {
                const std::size_t indent = indentOf(line);
                std::string code;
                for (++i; i < lines.size(); ++i) {
                    const std::string text = trimmed(lines[i]);
                    if (text.compare(0, fence.size(), fence) == 0 && text.find_first_not_of(fence[0]) == std::string::npos) {
                        ++i;
                        break;
                    }
                    code += withoutIndent(lines[i], indent) + "\n";
                }
                html += codeBlock(code);
            } else if (const std::size_t level = headingLevel(line)) {
                std::string text = trimmed(line).substr(level);
                text = trimmed(text);
                const std::size_t end = text.find_last_not_of('#');
                if (end == std::string::npos) text.clear();
                else if (end + 1 < text.size() && text[end] == ' ') text = trimmed(text.substr(0, end));
                const std::string name = "h" + std::to_string(level);
                html += "<" + name + ">" + inlines(text) + "</" + name + ">\n";
                ++i;
            } else if (isRule(line)) {
                html += "<hr>\n";
                ++i;
            } else if (trimmed(line)[0] == '>') {
                Lines quoted;
                for (; i < lines.size() && !trimmed(lines[i]).empty(); ++i) {
                    std::string text = trimmed(lines[i]);
                    if (text[0] == '>') text.erase(0, text.size() > 1 && text[1] == ' ' ? 2 : 1);
                    quoted.push_back(text);
                }
                html += "<table cellspacing=0 cellpadding=0><tr><td width=3 bgcolor=\"" + colors.line +
                        "\"></td><td width=10></td><td>" + blocks(quoted, false, depth + 1) + "</td></tr></table>\n";
            } else if (readItem(line, item)) {
                html += list(lines, i, depth);
            } else if (i + 1 < lines.size() && line.find('|') != std::string::npos && isTableRule(lines[i + 1])) {
                html += table(lines, i);
            } else if (indentOf(line) >= 4) {
                std::string code;
                for (; i < lines.size() && (indentOf(lines[i]) >= 4 || trimmed(lines[i]).empty()); ++i)
                    code += withoutIndent(lines[i], 4) + "\n";
                html += codeBlock(code);
            } else {
                std::string text;
                bool broken = false;
                for (; i < lines.size() && !trimmed(lines[i]).empty(); ++i) {
                    if (!text.empty() && (headingLevel(lines[i]) || isFence(lines[i], fence) || isRule(lines[i]) ||
                                          trimmed(lines[i])[0] == '>' || readItem(lines[i], item)))
                        break;
                    if (!text.empty()) text += broken ? "\x01" : "\n";
                    std::string part = trimmed(lines[i]);
                    broken = lines[i].size() > 1 && lines[i].compare(lines[i].size() - 2, 2, "  ") == 0;
                    if (!part.empty() && part.back() == '\\') {
                        broken = true;
                        part.pop_back();
                    }
                    text += part;
                }
                html += tight ? inlines(text) + "\n" : "<p>" + inlines(text) + "</p>\n";
            }
        }
        return html;
    }

private:
    const MarkdownColors &colors;

    std::string codeBlock(std::string code) {
        while (!code.empty() && code.back() == '\n') code.pop_back();
        return "<table width=\"100%\" cellspacing=0 cellpadding=8 bgcolor=\"" + colors.code + "\"><tr><td><pre>" +
               escaped(code) + "</pre></td></tr></table>\n";
    }

    std::string list(const Lines &lines, std::size_t &i, int depth) {
        Item first;
        readItem(lines[i], first);
        const std::size_t indent = indentOf(lines[i]);
        std::string html = first.ordered ? "<ol>\n" : "<ul>\n";
        while (i < lines.size()) {
            Item item;
            if (!readItem(lines[i], item) || item.ordered != first.ordered || indentOf(lines[i]) > indent + 3 ||
                isRule(lines[i]))
                break;
            Lines content{item.content < lines[i].size() ? lines[i].substr(item.content) : ""};
            const std::size_t inner = item.content;
            std::string &start = content[0];
            if (start.compare(0, 4, "[ ] ") == 0) start.replace(0, 3, "\xE2\x98\x90");
            else if (start.compare(0, 4, "[x] ") == 0 || start.compare(0, 4, "[X] ") == 0) start.replace(0, 3, "\xE2\x98\x91");
            for (++i; i < lines.size(); ++i) {
                Item next;
                if (trimmed(lines[i]).empty()) {
                    // The list goes on after an empty line only with more of it.
                    std::size_t after = i;
                    while (after < lines.size() && trimmed(lines[after]).empty()) ++after;
                    if (after == lines.size() || (indentOf(lines[after]) < inner && !readItem(lines[after], next))) break;
                    content.emplace_back();
                } else if (indentOf(lines[i]) >= inner || (indentOf(lines[i]) > indent && readItem(lines[i], next))) {
                    content.push_back(withoutIndent(lines[i], inner));
                } else if (readItem(lines[i], next) || headingLevel(lines[i]) || trimmed(lines[i - 1]).empty()) {
                    break;
                } else {
                    content.push_back(trimmed(lines[i]));
                }
            }
            html += "<li>" + blocks(content, true, depth + 1) + "</li>\n";
            while (i < lines.size() && trimmed(lines[i]).empty()) ++i;
        }
        return html + (first.ordered ? "</ol>\n" : "</ul>\n");
    }

    std::string table(const Lines &lines, std::size_t &i) {
        const Lines head = cellsOf(lines[i]), rules = cellsOf(lines[i + 1]);
        const auto align = [&](std::size_t column) -> std::string {
            const std::string rule = column < rules.size() ? trimmed(rules[column]) : "";
            const bool right = !rule.empty() && rule.back() == ':', left = !rule.empty() && rule[0] == ':';
            return right ? left ? " align=center" : " align=right" : "";
        };
        std::string html = "<table border=1 cellspacing=0 cellpadding=4><tr>";
        for (std::size_t column = 0; column < head.size(); ++column)
            html += "<td" + align(column) + "><b>" + inlines(trimmed(head[column])) + "</b></td>";
        html += "</tr>\n";
        for (i += 2; i < lines.size() && lines[i].find('|') != std::string::npos; ++i) {
            const Lines row = cellsOf(lines[i]);
            html += "<tr>";
            for (std::size_t column = 0; column < head.size(); ++column)
                html += "<td" + align(column) + ">" + (column < row.size() ? inlines(trimmed(row[column])) : "") + "</td>";
            html += "</tr>\n";
        }
        return html + "</table>\n";
    }

    std::string inlines(const std::string &text, int depth = 0) {
        std::string html;
        if (depth > 20) return escaped(text);
        for (std::size_t i = 0; i < text.size();) {
            const char c = text[i];
            const auto wrapped = [&](const std::string &mark, const char *tag) {
                if (text.compare(i, mark.size(), mark)) return false;
                const std::size_t start = i + mark.size();
                if (start >= text.size() || std::isspace(static_cast<unsigned char>(text[start]))) return false;
                // Names such as my_long_name are no emphasis.
                if (mark[0] == '_' && i && std::isalnum(static_cast<unsigned char>(text[i - 1]))) return false;
                for (std::size_t end = text.find(mark, start + 1); end != std::string::npos; end = text.find(mark, end + 1)) {
                    if (std::isspace(static_cast<unsigned char>(text[end - 1]))) continue;
                    const std::size_t after = end + mark.size();
                    if (mark.size() == 1 && after < text.size() && text[after] == mark[0]) {
                        ++end;
                        continue;
                    }
                    if (mark[0] == '_' && after < text.size() && std::isalnum(static_cast<unsigned char>(text[after]))) continue;
                    html += std::string("<") + tag + ">" + inlines(text.substr(start, end - start), depth + 1) + "</" + tag + ">";
                    i = after;
                    return true;
                }
                return false;
            };
            if (c == '\x01') {
                html += "<br>";
                ++i;
            } else if (c == '\\' && i + 1 < text.size() && std::ispunct(static_cast<unsigned char>(text[i + 1]))) {
                html += escaped(text.substr(i + 1, 1));
                i += 2;
            } else if (c == '`') {
                const std::size_t stop = text.find_first_not_of('`', i);
                const std::string mark = text.substr(i, stop == std::string::npos ? stop : stop - i);
                const std::size_t end = stop == std::string::npos ? stop : text.find(mark, stop);
                if (end == std::string::npos) {
                    html += mark;
                    i += mark.size();
                } else {
                    html += "<code>" + escaped(trimmed(text.substr(stop, end - stop))) + "</code>";
                    i = end + mark.size();
                }
            } else if (c == '!' && i + 1 < text.size() && text[i + 1] == '[') {
                // Only the description: pictures of a file could be anywhere.
                std::size_t end = 0;
                std::string label, target;
                if (link(text, i + 1, end, label, target)) {
                    html += "<i>" + escaped(label.empty() ? "Picture" : label) + "</i>";
                    i = end;
                } else {
                    html += c;
                    ++i;
                }
            } else if (c == '[') {
                std::size_t end = 0;
                std::string label, target;
                if (link(text, i, end, label, target)) {
                    const std::string shown = inlines(label, depth + 1);
                    // Only pages of the web open from here.
                    const bool web = target.compare(0, 8, "https://") == 0 || target.compare(0, 7, "http://") == 0;
                    html += web ? "<a href=\"" + escaped(target) + "\">" + shown + "</a>" : shown;
                    i = end;
                } else {
                    html += c;
                    ++i;
                }
            } else if (c == 'h' && (text.compare(i, 8, "https://") == 0 || text.compare(i, 7, "http://") == 0) &&
                       (i == 0 || !std::isalnum(static_cast<unsigned char>(text[i - 1])))) {
                std::size_t end = text.find_first_of(" \t\n<>\"\x01", i);
                if (end == std::string::npos) end = text.size();
                while (end > i && std::string(".,:;!?)'*_").find(text[end - 1]) != std::string::npos) --end;
                const std::string target = escaped(text.substr(i, end - i));
                html += "<a href=\"" + target + "\">" + target + "</a>";
                i = end;
            } else if (!wrapped("**", "b") && !wrapped("__", "b") && !wrapped("~~", "s") && !wrapped("*", "i") &&
                       !wrapped("_", "i")) {
                html += escaped(text.substr(i, 1));
                ++i;
            }
        }
        return html;
    }

    static bool link(const std::string &text, std::size_t open, std::size_t &end, std::string &label, std::string &target) {
        int depth = 0;
        std::size_t close = open;
        for (; close < text.size(); ++close) {
            if (text[close] == '\\') ++close;
            else if (text[close] == '[') ++depth;
            else if (text[close] == ']' && !--depth) break;
        }
        if (close + 1 >= text.size() || text[close + 1] != '(') return false;
        const std::size_t stop = text.find(')', close);
        if (stop == std::string::npos) return false;
        label = text.substr(open + 1, close - open - 1);
        target = trimmed(text.substr(close + 2, stop - close - 2));
        // Without a title such as "…"
        target = target.substr(0, target.find_first_of(" \t"));
        end = stop + 1;
        return true;
    }
};

} // namespace

std::string markdownToHtml(const std::string &markdown, const MarkdownColors &colors) {
    Lines lines(1);
    for (const char c : markdown) {
        if (c == '\n') lines.emplace_back();
        // The writer uses this one for line breaks.
        else if (c != '\x01') lines.back() += c;
    }
    return "<html><body text=\"" + colors.text + "\" bgcolor=\"" + colors.background + "\" link=\"" + colors.link + "\">" +
           Writer(colors).blocks(lines) + "</body></html>";
}

} // namespace clover
