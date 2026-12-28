#include "json.h"
#include <charconv>
#include <cmath>
#include <cstdint>
#include <stdexcept>

namespace clover {
namespace {

[[noreturn]] void invalid() { throw std::runtime_error("This notebook file is not valid JSON."); }

void putCharacter(std::string &to, std::uint32_t code) {
    if (code < 0x80) {
        to += static_cast<char>(code);
    } else if (code < 0x800) {
        to += static_cast<char>(0xC0 | code >> 6);
        to += static_cast<char>(0x80 | (code & 63));
    } else if (code < 0x10000) {
        to += static_cast<char>(0xE0 | code >> 12);
        to += static_cast<char>(0x80 | (code >> 6 & 63));
        to += static_cast<char>(0x80 | (code & 63));
    } else {
        to += static_cast<char>(0xF0 | code >> 18);
        to += static_cast<char>(0x80 | (code >> 12 & 63));
        to += static_cast<char>(0x80 | (code >> 6 & 63));
        to += static_cast<char>(0x80 | (code & 63));
    }
}

class Reader {
public:
    explicit Reader(const std::string &source) : at(source.data()), end(at + source.size()) {}

    Json all() {
        Json result = value(0);
        space();
        if (at != end) invalid();
        return result;
    }

private:
    const char *at;
    const char *end;

    void space() {
        while (at != end && (*at == ' ' || *at == '\n' || *at == '\r' || *at == '\t')) ++at;
    }
    char next() {
        if (at == end) invalid();
        return *at++;
    }
    bool take(char expected) {
        space();
        if (at == end || *at != expected) return false;
        ++at;
        return true;
    }
    void word(const char *rest) {
        for (; *rest; ++rest)
            if (next() != *rest) invalid();
    }
    unsigned hex() {
        unsigned code = 0;
        for (int i = 0; i < 4; ++i) {
            const char c = next();
            code <<= 4;
            if (c >= '0' && c <= '9') code |= unsigned(c - '0');
            else if (c >= 'a' && c <= 'f') code |= unsigned(c - 'a' + 10);
            else if (c >= 'A' && c <= 'F') code |= unsigned(c - 'A' + 10);
            else invalid();
        }
        return code;
    }
    // After the opening quote.
    std::string string() {
        std::string result;
        for (;;) {
            const char c = next();
            if (c == '"') return result;
            if (static_cast<unsigned char>(c) < 32) invalid();
            if (c != '\\') {
                result += c;
                continue;
            }
            switch (next()) {
            case '"': result += '"'; break;
            case '\\': result += '\\'; break;
            case '/': result += '/'; break;
            case 'b': result += '\b'; break;
            case 'f': result += '\f'; break;
            case 'n': result += '\n'; break;
            case 'r': result += '\r'; break;
            case 't': result += '\t'; break;
            case 'u': {
                std::uint32_t code = hex();
                // Two halves of one character
                if (code >= 0xD800 && code < 0xDC00 && end - at >= 6 && at[0] == '\\' && at[1] == 'u') {
                    const char *before = at;
                    at += 2;
                    const unsigned low = hex();
                    if (low >= 0xDC00 && low < 0xE000) code = 0x10000 + ((code - 0xD800) << 10) + (low - 0xDC00);
                    else at = before;
                }
                putCharacter(result, code);
                break;
            }
            default: invalid();
            }
        }
    }
    Json number() {
        const char *start = at;
        if (*at == '-') ++at;
        const auto digits = [&] {
            const char *first = at;
            while (at != end && *at >= '0' && *at <= '9') ++at;
            if (at == first) invalid();
            return at - first;
        };
        const bool zero = at != end && *at == '0';
        if (digits() > 1 && zero) invalid();
        if (at != end && *at == '.') {
            ++at;
            digits();
        }
        if (at != end && (*at == 'e' || *at == 'E')) {
            ++at;
            if (at != end && (*at == '+' || *at == '-')) ++at;
            digits();
        }
        double result = 0;
        const auto [stop, error] = std::from_chars(start, at, result);
        if (error == std::errc::result_out_of_range) {
            // Too small is 0. Too large would be infinite, which nothing here allows.
            result = std::strtod(std::string(start, at).c_str(), nullptr);
        } else if (error != std::errc() || stop != at) {
            invalid();
        }
        return result;
    }
    Json value(int depth) {
        if (depth > 200) invalid();
        space();
        if (at == end) invalid();
        switch (*at) {
        case '{': {
            ++at;
            Json result = Json::object();
            if (take('}')) return result;
            do {
                if (!take('"')) invalid();
                std::string name = string();
                if (!take(':')) invalid();
                result.set(std::move(name), value(depth + 1));
            } while (take(','));
            if (!take('}')) invalid();
            return result;
        }
        case '[': {
            ++at;
            Json result = Json::list();
            if (take(']')) return result;
            do result.add(value(depth + 1));
            while (take(','));
            if (!take(']')) invalid();
            return result;
        }
        case '"': ++at; return string();
        case 't': word("true"); return true;
        case 'f': word("false"); return false;
        case 'n': word("null"); return {};
        default: return number();
        }
    }
};

void quote(std::string &to, const std::string &text) {
    static const char digits[] = "0123456789abcdef";
    to += '"';
    for (std::size_t i = 0; i < text.size(); ++i) {
        const unsigned char c = static_cast<unsigned char>(text[i]);
        switch (c) {
        case '"': to += "\\\""; break;
        case '\\': to += "\\\\"; break;
        case '\b': to += "\\b"; break;
        case '\f': to += "\\f"; break;
        case '\n': to += "\\n"; break;
        case '\r': to += "\\r"; break;
        case '\t': to += "\\t"; break;
        default:
            if (c < 32) {
                to += "\\u00";
                to += digits[c >> 4];
                to += digits[c & 15];
            } else if (c == 0xED && i + 2 < text.size() && static_cast<unsigned char>(text[i + 1]) >= 0xA0) {
                // Half of a character, which UTF-8 can't have
                to += "\\ud";
                to += digits[static_cast<unsigned char>(text[i + 1]) >> 2 & 15];
                to += digits[(static_cast<unsigned char>(text[i + 1]) & 3) << 2 |
                             (static_cast<unsigned char>(text[i + 2]) >> 4 & 3)];
                to += digits[static_cast<unsigned char>(text[i + 2]) & 15];
                i += 2;
            } else {
                to += static_cast<char>(c);
            }
        }
    }
    to += '"';
}

} // namespace

std::string numberText(double value) {
    if (!std::isfinite(value)) return "null";
    if (value == 0) return "0";
    char buffer[40];
    const auto written = std::to_chars(buffer, buffer + sizeof buffer, std::fabs(value), std::chars_format::scientific);
    // As d.ddde±xx, from which JavaScript's own form is made.
    std::string digits;
    const char *at = buffer;
    for (; at != written.ptr && *at != 'e'; ++at)
        if (*at != '.') digits += *at;
    const int point = std::stoi(std::string(at + 1, static_cast<const char *>(written.ptr))) + 1;
    const int count = static_cast<int>(digits.size());
    std::string result = value < 0 ? "-" : "";
    if (point > 0 && point <= 21) {
        if (count <= point) return result + digits + std::string(std::size_t(point - count), '0');
        return result + digits.substr(0, std::size_t(point)) + "." + digits.substr(std::size_t(point));
    }
    if (point > -6 && point <= 0) return result + "0." + std::string(std::size_t(-point), '0') + digits;
    result += digits[0];
    if (count > 1) result += "." + digits.substr(1);
    return result + "e" + (point > 0 ? "+" : "-") + std::to_string(std::abs(point - 1));
}

double numberOf(const std::string &text) {
    double result = 0;
    const char *end = text.data() + text.size();
    const auto [stop, error] = std::from_chars(text.data(), end, result);
    if (stop != end || (error != std::errc() && error != std::errc::result_out_of_range))
        throw std::runtime_error("Not a number: " + text);
    return result;
}
double shortened(double value, int digits) {
    char buffer[40];
    const auto written = std::to_chars(buffer, buffer + sizeof buffer, value, std::chars_format::scientific, digits - 1);
    return numberOf(std::string(buffer, written.ptr));
}

const Json *Json::find(const std::string &name) const {
    for (auto member = fields.rbegin(); member != fields.rend(); ++member)
        if (member->first == name) return &member->second;
    return nullptr;
}

Json Json::parse(const std::string &source) { return Reader(source).all(); }

std::string Json::write() const {
    std::string result;
    write(result, 0, false);
    return result;
}

void Json::write(std::string &to, int depth, bool oneLine) const {
    const auto line = [&](int level) {
        if (oneLine) return;
        to += '\n';
        to.append(std::size_t(level) * 2, ' ');
    };
    switch (kind) {
    case Kind::null: to += "null"; break;
    case Kind::boolean: to += flag ? "true" : "false"; break;
    case Kind::number: to += numberText(value); break;
    case Kind::text: quote(to, words); break;
    case Kind::list:
        to += '[';
        for (std::size_t i = 0; i < elements.size(); ++i) {
            if (i) to += ',';
            line(depth + 1);
            elements[i].write(to, depth + 1, oneLine);
        }
        if (!elements.empty()) line(depth);
        to += ']';
        break;
    case Kind::object:
        to += '{';
        for (std::size_t i = 0; i < fields.size(); ++i) {
            if (i) to += ',';
            line(depth + 1);
            quote(to, fields[i].first);
            to += ": ";
            fields[i].second.write(to, depth + 1, fields[i].first == "values");
        }
        if (!fields.empty()) line(depth);
        to += '}';
        break;
    }
}

} // namespace clover
