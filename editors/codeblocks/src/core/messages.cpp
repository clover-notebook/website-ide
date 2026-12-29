#include "messages.h"
#include <algorithm>
#include <stdexcept>

namespace clover {
namespace {
constexpr std::size_t longest = 128 * 1024 * 1024;
constexpr char alphabet[] = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
} // namespace

MessageReader::MessageReader(const std::string &token, std::function<void(const std::string &)> onText,
                             std::function<void(const Message &)> onMessage)
    : opening("\x1b]" + token + ";"), onText(std::move(onText)), onMessage(std::move(onMessage)) {}

void MessageReader::read(const char *data, std::size_t size) {
    waiting.append(data, size);
    divide();
}

void MessageReader::divide() {
    std::size_t from = 0;
    for (;;) {
        if (inside) {
            const std::size_t end = waiting.find('\a', from + searched);
            if (end == std::string::npos) {
                searched = waiting.size() - from;
                if (searched > longest) throw std::runtime_error("The program sent too much at once.");
                break;
            }
            Message message;
            std::size_t start = from;
            bool named = false;
            while (start <= end) {
                std::size_t stop = waiting.find(';', start);
                if (stop == std::string::npos || stop > end) stop = end;
                std::string part = waiting.substr(start, stop - start);
                if (named) message.values.push_back(std::move(part));
                else message.name = std::move(part);
                named = true;
                start = stop + 1;
            }
            from = end + 1;
            inside = false;
            searched = 0;
            onMessage(message);
            continue;
        }
        const std::size_t at = waiting.find(opening, from);
        if (at != std::string::npos) {
            if (at > from) onText(waiting.substr(from, at - from));
            from = at + opening.size();
            inside = true;
            continue;
        }
        // The start of a message can be cut in two.
        const std::size_t left = waiting.size() - from;
        std::size_t kept = std::min(opening.size() - 1, left);
        while (kept && waiting.compare(waiting.size() - kept, kept, opening, 0, kept)) --kept;
        if (left > kept) onText(waiting.substr(from, left - kept));
        from = waiting.size() - kept;
        break;
    }
    waiting.erase(0, from);
}

void MessageReader::end() {
    if (!inside && !waiting.empty()) onText(waiting);
    waiting.clear();
}

std::optional<std::string> textValue(const std::string &hex) {
    if (hex == "-") return std::nullopt;
    const auto digit = [](char c) { return c <= '9' ? c - '0' : (c | 32) - 'a' + 10; };
    std::string result;
    for (std::size_t i = 0; i + 1 < hex.size(); i += 2) result += char(digit(hex[i]) << 4 | digit(hex[i + 1]));
    return result;
}

std::string bytesValue(const std::string &base64) {
    static const auto table = [] {
        std::vector<int> values(256, -1);
        for (int i = 0; i < 64; ++i) values[std::size_t(alphabet[i])] = i;
        return values;
    }();
    std::string result;
    result.reserve(base64.size() / 4 * 3);
    unsigned group = 0;
    int bits = 0;
    for (const char c : base64) {
        const int value = table[static_cast<unsigned char>(c)];
        if (value < 0) continue;
        group = group << 6 | unsigned(value);
        bits += 6;
        if (bits >= 8) {
            bits -= 8;
            result += char(group >> bits & 255);
        }
    }
    return result;
}

std::string toBase64(const std::string &bytes) {
    std::string result;
    result.reserve((bytes.size() + 2) / 3 * 4);
    for (std::size_t i = 0; i < bytes.size(); i += 3) {
        const auto byte = [&](std::size_t at) { return at < bytes.size() ? unsigned(static_cast<unsigned char>(bytes[at])) : 0u; };
        const unsigned group = byte(i) << 16 | byte(i + 1) << 8 | byte(i + 2);
        result += alphabet[group >> 18 & 63];
        result += alphabet[group >> 12 & 63];
        result += i + 1 < bytes.size() ? alphabet[group >> 6 & 63] : '=';
        result += i + 2 < bytes.size() ? alphabet[group & 63] : '=';
    }
    return result;
}

} // namespace clover
