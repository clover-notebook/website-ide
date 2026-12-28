// Collects what a cell draws with plot.h, picture.h and sound.h.
#pragma once
#include "messages.h"
#include "notebook.h"

namespace clover {

class ChartRecorder {
public:
    /** False for a message that has nothing to do with charts. Throws std::runtime_error at a wrong call. */
    bool receive(const Message &message);
    /** Adds what was drawn since the last time to an output. */
    void take(Output &to);

private:
    void count();
    Chart &chart(Chart::Kind kind);
    Chart &add(Chart chart);

    // Points outside of any chart have a list of their own, as in older notebooks.
    std::vector<Series> series;
    std::vector<Chart> charts;
    // The last chart takes more data until another kind or title comes.
    bool open = false;
    // A chart gets its kind from its first data.
    std::optional<Chart> started;
    std::optional<int> bins;
    std::size_t points = 0, cells = 0;
};

/** What a picture message has, after checking it. */
struct Pixels {
    std::string title;
    int width, height, channels;
    std::string bytes;
};
Pixels readPixels(const Message &message);
/** A WAV file with 16 bits for each sample. */
Sound readSound(const Message &message);

} // namespace clover
