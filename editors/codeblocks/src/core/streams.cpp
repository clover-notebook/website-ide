#include "streams.h"
#include <algorithm>
#include <climits>
#include <cstdlib>

namespace clover {

namespace {

// A program can close one of its streams, or send it elsewhere.
constexpr std::size_t waitingLimit = 8 * 1024 * 1024;

using Item = std::variant<std::string, Message>;
/** The step of a mark, or -1 for anything else. */
int markOf(const Item &item) {
    const Message *message = std::get_if<Message>(&item);
    if (!message || message->name != "cell") return -1;
    return message->values.empty() ? 0 : std::atoi(message->values[0].c_str());
}

} // namespace

CellStreams::CellStreams(const std::string &token, Listener listener) : listener(std::move(listener)) {
    for (std::size_t i = 0; i < streams.size(); ++i)
        streams[i].reader = std::make_unique<MessageReader>(
            token,
            [this, i](const std::string &text) {
                waiting += text.size();
                streams[i].items.push_back(text);
            },
            [this, i](const Message &message) {
                // Errors only have marks.
                if (i == 0 || message.name == "cell") streams[i].items.push_back(message);
            });
}

void CellStreams::read(const char *data, std::size_t size, bool error) {
    streams[error].reader->read(data, size);
    drain();
}

void CellStreams::end() {
    for (Stream &stream : streams) stream.reader->end();
    ended = true;
    drain();
}

void CellStreams::drain() {
    for (;;) {
        bool ready = true;
        int next = INT_MAX;
        for (std::size_t i = 0; i < streams.size(); ++i) {
            auto &items = streams[i].items;
            while (!items.empty() && markOf(items.front()) < 0) {
                const Item item = std::move(items.front());
                items.pop_front();
                if (const std::string *text = std::get_if<std::string>(&item)) {
                    waiting -= text->size();
                    listener.show(*text, i == 1);
                } else listener.receive(std::get<Message>(item));
            }
            if (items.empty()) ready = ready && (ended || waiting > waitingLimit);
            else next = std::min(next, markOf(items.front()));
        }
        if (!ready || next == INT_MAX) return;
        for (Stream &stream : streams)
            if (!stream.items.empty() && markOf(stream.items.front()) == next) stream.items.pop_front();
        listener.enter(next);
    }
}

} // namespace clover
