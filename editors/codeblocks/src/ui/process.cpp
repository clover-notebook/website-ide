#include "process.h"
#include <cstdio>
#include <cstring>
#include <fstream>
#include <wx/stream.h>

namespace clover {

/** Lives until the system says that the program ended, also after its owner. */
class Process::Child : public wxProcess {
public:
    explicit Child(Process *owner) : wxProcess(wxPROCESS_REDIRECT), owner(owner) {}
    void OnTerminate(int, int status) override {
        if (owner) owner->ended(status);
        delete this;
    }
    Process *owner;
};

Process::Process(std::function<void(const char *, std::size_t, bool)> onOutput, std::function<void(int)> onEnd)
    : onOutput(std::move(onOutput)), onEnd(std::move(onEnd)), alive(std::make_shared<bool>(true)) {
    timer.Bind(wxEVT_TIMER, [this](wxTimerEvent &) { read(false); });
}

Process::~Process() {
    *alive = false;
    timer.Stop();
    if (!child) return;
    child->owner = nullptr;
    kill();
}

bool Process::start(const wxString &command, const wxExecuteEnv &environment) {
    child = new Child(this);
    pid = wxExecute(command, wxEXEC_ASYNC | wxEXEC_HIDE_CONSOLE | wxEXEC_MAKE_GROUP_LEADER, child, &environment);
    if (pid <= 0) {
        // wxWidgets keeps the object only for a program that started.
        delete child;
        child = nullptr;
        return false;
    }
    timer.Start(20);
    return true;
}

void Process::write(const std::string &text) {
    if (inputOpen()) child->GetOutputStream()->Write(text.data(), text.size());
}

void Process::closeInput() {
    if (inputOpen()) child->CloseOutput();
}

bool Process::inputOpen() const { return child && child->GetOutputStream(); }

void Process::kill() {
    if (child) wxProcess::Kill(int(pid), wxSIGKILL, wxKILL_CHILDREN);
}

int Process::waitsForInput() const {
#ifdef __linux__
    std::ifstream file("/proc/" + std::to_string(pid) + "/syscall");
    std::string call;
    if (!std::getline(file, call)) return -1;
    // read is 0 on x86-64 and 63 on Arm. Its first argument is the input.
    return call.rfind("0 0x0 ", 0) == 0 || call.rfind("63 0x0 ", 0) == 0;
#else
    return -1;
#endif
}

void Process::read(bool everything) {
    const std::shared_ptr<bool> here = alive;
    char buffer[16384];
    // A program that never stops printing must not hold up the window.
    for (int turn = 0; everything || turn < 16; ++turn) {
        bool more = false;
        for (bool error : {false, true}) {
            if (!child) return;
            if (!(error ? child->IsErrorAvailable() : child->IsInputAvailable())) continue;
            wxInputStream *stream = error ? child->GetErrorStream() : child->GetInputStream();
            stream->Read(buffer, sizeof buffer);
            const std::size_t size = stream->LastRead();
            if (!size) continue;
            more = true;
            onOutput(buffer, size, error);
            if (!*here) return;
        }
        if (!more) return;
    }
}

void Process::ended(int status) {
    const std::shared_ptr<bool> here = alive;
    timer.Stop();
    read(true);
    if (!*here) return;
    child = nullptr;
    // A copy, because this object can be gone before the call returns.
    const auto report = onEnd;
    report(status);
}

} // namespace clover
