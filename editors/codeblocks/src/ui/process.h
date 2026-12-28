// A program that runs in the background, with its input and output.
#pragma once
#include <functional>
#include <memory>
#include <string>
#include <wx/process.h>
#include <wx/timer.h>
#include <wx/utils.h>

namespace clover {

class Process {
public:
    /** `onEnd` gets the exit code. A negative one is the signal that ended the program. */
    Process(std::function<void(const char *, std::size_t, bool error)> onOutput, std::function<void(int)> onEnd);
    /** Ends the program too. */
    ~Process();

    bool start(const wxString &command, const wxExecuteEnv &environment);
    void write(const std::string &text);
    void closeInput();
    void kill();
    bool inputOpen() const;
    /** Whether the program waits for input right now: 1 for yes, 0 for no, -1 where the system can't tell. */
    int waitsForInput() const;

private:
    class Child;
    void ended(int status);
    void read(bool everything);

    std::function<void(const char *, std::size_t, bool)> onOutput;
    std::function<void(int)> onEnd;
    Child *child = nullptr;
    long pid = 0;
    wxTimer timer;
    // Cleared once this object is gone, because a callback can destroy it.
    std::shared_ptr<bool> alive;
};

} // namespace clover
