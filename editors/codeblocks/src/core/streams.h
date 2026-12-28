// Puts the output and the errors of a program together, cell by cell.
#pragma once
#include "messages.h"
#include <array>
#include <deque>
#include <memory>
#include <variant>

namespace clover {

/**
 * Both streams have a mark for each cell. What one of them brings after a mark
 * waits until the other one got there too, or an error would show below the
 * cell that follows it.
 */
class CellStreams {
public:
    struct Listener {
        std::function<void(int step)> enter;
        std::function<void(const std::string &bytes, bool error)> show;
        std::function<void(const Message &)> receive;
    };
    CellStreams(const std::string &token, Listener listener);
    void read(const char *data, std::size_t size, bool error);
    /** Nothing more comes from both. */
    void end();

private:
    struct Stream {
        std::unique_ptr<MessageReader> reader;
        std::deque<std::variant<std::string, Message>> items;
    };
    void drain();

    Listener listener;
    std::array<Stream, 2> streams;
    std::size_t waiting = 0;
    bool ended = false;
};

} // namespace clover
