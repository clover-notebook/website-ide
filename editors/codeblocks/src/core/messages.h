// Reads what clover_cells.c (in editors/cells) writes between the output of a
// program: ESC ] token ; name ; values BEL.
#pragma once
#include <functional>
#include <optional>
#include <string>
#include <vector>

namespace clover {

struct Message {
    std::string name;
    std::vector<std::string> values;
};

class MessageReader {
public:
    MessageReader(const std::string &token, std::function<void(const std::string &)> onText,
                  std::function<void(const Message &)> onMessage);
    void read(const char *data, std::size_t size);
    /** Nothing more comes. */
    void end();

private:
    void divide();

    const std::string opening;
    std::function<void(const std::string &)> onText;
    std::function<void(const Message &)> onMessage;
    std::string waiting;
    bool inside = false;
    // How much of an open message was searched for its end already.
    std::size_t searched = 0;
};

/** A text that can be NULL in C, which is empty here. */
std::optional<std::string> textValue(const std::string &hex);
std::string bytesValue(const std::string &base64);
std::string toBase64(const std::string &bytes);

} // namespace clover
