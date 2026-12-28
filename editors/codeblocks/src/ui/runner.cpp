#include "runner.h"
#include "settings.h"
#include "text.h"
#include <sdk.h>
#ifndef CB_PRECOMP
#include <logmanager.h>
#include <manager.h>
#endif
#include <random>
#include <regex>
#include <sstream>
#include <stdexcept>
#include <wx/dir.h>
#include <wx/ffile.h>
#include <wx/filename.h>
#include <wx/mstream.h>
#include <wx/image.h>

namespace clover {

namespace {

constexpr std::size_t outputLimit = 512 * 1024;
const wxString separator = wxFileName::GetPathSeparator();

std::string randomToken() {
    static std::random_device device;
    std::string token;
    for (int i = 0; i < 18; ++i) token += "0123456789abcdef"[device() & 15];
    return token;
}

/** What a program says when it can't go on, or an empty text. */
std::string crashOf(int status) {
    static const std::string memory = "The program used memory that isn’t its own (segmentation fault).";
    static const std::string number = "The program divided by zero, or did another impossible calculation.";
#ifdef __WXMSW__
    switch (static_cast<unsigned>(status)) {
    case 0xc0000005: return memory;
    case 0xc0000094: return number;
    case 0xc00000fd: return "The program used up its stack, often through endless recursion.";
    case 0xc0000135: return "A DLL that the program needs is missing. Is its folder in PATH?";
    }
#else
    switch (status) {
    case -11: return memory;
    case -8: return number;
    case -7: return "The program used memory that isn’t its own (bus error).";
    case -6: return "The program stopped itself (abort).";
    case -4: return "The program reached code that it can’t run.";
    }
    if (status < 0) return "The program was ended by signal " + std::to_string(-status) + ".";
#endif
    return "";
}

bool includes(const std::string &code, const std::string &header) {
    return std::regex_search(code, std::regex("#\\s*include\\s*[<\"]" + header + "[>\"]"));
}

/** Whether the linker didn't find a function of plot.h, picture.h or sound.h. */
bool missesOurs(const std::string &text) {
    static const std::regex ours("\\b_?(plot(_\\w+)?|show_picture|play_sound)\\b");
    std::istringstream lines(text);
    for (std::string line; std::getline(lines, line);)
        if (line.find("ndefined ") != std::string::npos && line.size() < 2000 && std::regex_search(line, ours)) return true;
    return false;
}

/** Whether the linker can't put clover_clocks.c in place of the clocks. */
bool missesClocks(const std::string &text) {
    for (const char *sign : {"__real_", "__wrap_", "--wrap"})
        if (text.find(sign) != std::string::npos) return true;
    return false;
}

std::string bytesOf(const wxString &path) {
    std::string bytes;
    if (!wxFileExists(path)) return bytes;
    wxFFile from(path, "rb");
    if (!from.IsOpened()) return bytes;
    bytes.resize(std::size_t(from.Length()));
    bytes.resize(from.Read(&bytes[0], bytes.size()));
    return bytes;
}

Picture pictureOf(const Pixels &pixels) {
    // wxWidgets keeps the transparency apart from the colors.
    wxImage image(pixels.width, pixels.height, false);
    if (pixels.channels == 4 || pixels.channels == 2) image.SetAlpha();
    const auto *from = reinterpret_cast<const unsigned char *>(pixels.bytes.data());
    unsigned char *to = image.GetData(), *alpha = image.HasAlpha() ? image.GetAlpha() : nullptr;
    const std::size_t count = std::size_t(pixels.width) * std::size_t(pixels.height);
    for (std::size_t i = 0; i < count; ++i, from += pixels.channels) {
        const bool gray = pixels.channels < 3;
        for (int part = 0; part < 3; ++part) *to++ = from[gray ? 0 : part];
        if (alpha) *alpha++ = from[pixels.channels - 1];
    }
    wxMemoryOutputStream stream;
    image.SaveFile(stream, wxBITMAP_TYPE_PNG);
    std::string png(stream.GetSize(), '\0');
    stream.CopyTo(&png[0], png.size());
    return {pixels.title, pixels.width, pixels.height, toBase64(png)};
}

} // namespace

Runner::Runner(RunListener &listener) : listener(listener) {
    timer.Bind(wxEVT_TIMER, [this](wxTimerEvent &) { look(); });
}
Runner::~Runner() {
    process.reset();
    if (!folder.empty()) wxFileName::Rmdir(folder, wxPATH_RMDIR_RECURSIVE);
}

void Runner::restart() {
    stop();
    steps.clear();
    traces.clear();
    times.clear();
}

void Runner::run(const wxString &path, const Notebook &notebook, int selected) {
    if (now != State::idle) return;
    free = notebook.mode == Mode::free;
    language = notebook.language;
    file = path;
    const bool fresh = selected < 0 || !free;
    plan = planNotebook(notebook.cells, selected, fresh ? std::vector<Step>() : steps, notebook.mode, language, free);
    toolchain = std::make_unique<Toolchain>(file, language);
    if (fresh) {
        steps.clear();
        traces.clear();
        times.clear();
    }
    ids.clear();
    for (const Cell &cell : notebook.cells) ids.push_back(cell.id);
    reads = readsInput(plan.source);
    stopped = retried = changed = false;
    repeats = true;
    step = -1;
    written = 0;
    failure.clear();
    said.clear();
    heard.clear();
    finished.clear();
    shown = {};
    charts = {};
    outputText = errorText = {};
    place = ids[std::size_t(plan.cells[plan.replay])];

    static int runs = 0;
    folder = workFolder() + separator + wxString::Format("run-%d", ++runs);
    wxFileName::Mkdir(folder, wxS_DIR_DEFAULT, wxPATH_MKDIR_FULL);
    prepare(false, true);
    now = State::building;
    listener.cellStarts(place);
    nextCommand();
}

void Runner::prepare(bool everything, bool clocks) {
    const wxString extension = language == Language::c ? "c" : "cpp";
    const wxString source = folder + separator + "notebook." + extension;
    wxFFile to(source, "wb");
    if (!to.IsOpened() || to.Write(plan.source.data(), plan.source.size()) != plan.source.size() || !to.Close())
        throw std::runtime_error("There is no room for temporary files.");

    commands.clear();
    command = 0;
    std::vector<wxString> objects{folder + separator + "notebook.o"};
    commands.push_back({toolchain->compile(source, objects[0]), ""});
    // Ours are compiled once for each compiler and set of options.
    const auto own = [&](const wxString &name, const wxString &defines) {
        const wxString from = workFolder() + separator + name;
        const std::size_t key = std::hash<std::string>{}(toUtf8(toolchain->compileOwn(from, "", defines)));
        const wxString object = workFolder() + separator + wxString::Format("%s-%zx.o", name.BeforeLast('.'), key);
        objects.push_back(object);
        if (!wxFileExists(object)) commands.push_back({toolchain->compileOwn(from, object, defines), object});
    };
    wxString shows;
    for (const char *name : {"plot", "picture", "sound"})
        if (everything || includes(plan.source, std::string(name) + "\\.h"))
            shows += " -DCLOVER_" + wxString(name).Upper();
    own("clover_cells.c", shows);
    // Windows wants every function that a file names, so C has fewer of them.
    if (clocks) own("clover_clocks.c", toolchain->hasLibstdcxx() ? "-DCLOVER_LIBSTDCXX" : "");
    if (includes(plan.source, "cJSON\\.h") && !wxFileExists(wxFileName(file).GetPathWithSep() + "cJSON.c"))
        own("cJSON.c", "");
    if (includes(plan.source, "stb_ds\\.h") &&
        !std::regex_search(plan.source, std::regex("(^|\\n)\\s*#\\s*define\\s+STB_DS_IMPLEMENTATION\\b")))
        own("stb_ds.c", "");
    program = folder + separator + (!clocks ? "last" : everything ? "again" : "notebook") + (platform::windows ? ".exe" : "");
    commands.push_back({toolchain->link(objects, program, clocks), ""});
}

void Runner::nextCommand() {
    const wxString line = commands[command].line;
    Manager::Get()->GetLogManager()->DebugLog(line);
    process = std::make_unique<Process>(
        [this](const char *data, std::size_t size, bool) {
            if (said.size() < outputLimit) said.append(data, size);
        },
        [this](int status) { commandEnds(status); });
    if (!process->start(line, toolchain->environment()))
        return buildFails("The compiler could not start:\n" + toUtf8(line) + "\n");
    process->closeInput();
}

void Runner::commandEnds(int status) {
    if (stopped) return finish(false);
    if (status != 0) {
        if (!commands[command].keeps.empty()) wxRemoveFile(commands[command].keeps);
        // A header of the project can include ours.
        if (!retried && command + 1 == commands.size() && missesOurs(said)) {
            retried = true;
            said.clear();
            prepare(true, true);
            return nextCommand();
        }
        // The user can have chosen a linker or a library that this doesn't fit.
        if (repeats && command + 1 == commands.size() && missesClocks(said)) {
            repeats = false;
            said.clear();
            prepare(true, false);
            return nextCommand();
        }
        return buildFails(said);
    }
    if (++command < commands.size()) return nextCommand();
    listener.problemsFound(readProblems(said), ids);
    launch();
}

void Runner::buildFails(const std::string &text) {
    TextReader reader;
    std::string clean = explainCells(reader.read(text, true));
    // The folder of the build says nothing to anyone.
    const std::string own = toUtf8(folder + separator);
    for (std::size_t at; (at = clean.find(own)) != std::string::npos;) clean.erase(at, own.size());
    const std::vector<Problem> problems = readProblems(clean);
    listener.problemsFound(problems, ids);
    // The cell with the mistake says what is wrong.
    for (const Problem &problem : problems)
        if (problem.severity == Problem::Severity::error) {
            for (std::size_t i = plan.replay; i < plan.cells.size(); ++i)
                if (problem.cell >= 0 && plan.cells[i] == problem.cell) place = ids[std::size_t(problem.cell)];
            break;
        }
    listener.cellStarts(place);
    shown.text = clean.empty() ? "The build failed." : clean;
    shown.error = true;
    shown.errors = {{0, shown.text.size()}};
    changed = true;
    finish(false);
}

void Runner::launch() {
    const std::string token = randomToken();
    streams = std::make_unique<CellStreams>(
        token, CellStreams::Listener{
                   [this](int next) { enter(next); },
                   [this](const std::string &bytes, bool error) { show((error ? errorText : outputText).read(bytes), error); },
                   [this](const Message &message) { receive(message); },
               });
    wxExecuteEnv environment = toolchain->environment();
    environment.cwd = wxFileName(file).GetPath();
    environment.env["CLOVER_CELLS"] = token;
    environment.env["CLOVER_EARLIER"] = std::to_string(plan.replay);
    environment.env["CLOVER_TIMES"] = folder + separator + "times";
    environment.env["CLOVER_NEW_TIMES"] = folder + separator + "new-times";
    wxFFile(folder + separator + "times", "wb").Write(times.data(), times.size());
    environment.env.erase("LC_ALL");
    wxString before;
    if (wxGetEnv("LC_ALL", &before)) environment.env["LC_ALL"] = before;

    process = std::make_unique<Process>([this](const char *data, std::size_t size, bool error) { hear(data, size, error); },
                                        [this](int status) { programEnds(status); });
    now = State::running;
    lastSign = wxGetUTCTimeMillis();
    wxString line = "\"" + program + "\" " + readSettings().arguments;
    if (!process->start(line.Trim(), environment)) {
        fail("The program could not start. Another program, such as a virus scanner, can block it.");
        return finish(false);
    }
    timer.Start(50);
    // Lines that it got earlier come first, so that it reads the same again.
    for (std::size_t i = 0; i < plan.replay && i < traces.size(); ++i)
        for (const auto &line : traces[i]) {
            if (line) process->write(*line + "\n");
            else process->closeInput();
        }
    // Without this, a program that reads although nothing suggests it would
    // wait forever.
    if (!reads) process->closeInput();
}

bool Runner::isNew(int at) const {
    const bool livesOn = free && language == Language::cpp;
    return at >= int(plan.replay) && (at < int(plan.steps.size()) || !livesOn);
}

void Runner::hear(const char *data, std::size_t size, bool error) {
    lastSign = wxGetUTCTimeMillis();
    if (!failure.empty() || stopped) return;
    try {
        streams->read(data, size, error);
    } catch (const std::exception &problem) {
        fail(problem.what());
    }
}

void Runner::show(const std::string &text, bool error) {
    if (text.empty() || !failure.empty() || !isNew(step)) return;
    const std::size_t room = written < outputLimit ? outputLimit - written : 0;
    written += text.size();
    const std::size_t start = shown.text.size();
    if (text.size() <= room) shown.text += text;
    else {
        // Not in the middle of a character
        std::size_t end = room;
        while (end && (text[end] & 0xc0) == 0x80) --end;
        shown.text.append(text, 0, end);
    }
    if (error) {
        shown.error = true;
        if (!shown.errors.empty() && shown.errors.back().second == start) shown.errors.back().second = shown.text.size();
        else shown.errors.push_back({start, shown.text.size()});
    }
    changed = true;
    if (written > outputLimit) fail("Output stopped at 512 KiB. Check the program for an endless loop.");
}

void Runner::receive(const Message &message) {
    if (!isNew(step)) return;
    if (message.name == "picture") shown.pictures.push_back(pictureOf(readPixels(message)));
    else if (message.name == "sound") shown.sounds.push_back(readSound(message));
    else charts.receive(message);
    changed = true;
}

void Runner::enter(int next) {
    // What is left of the text belongs to the cell before.
    show(outputText.read("", true), false);
    show(errorText.read("", true), true);
    const int count = int(plan.steps.size());
    if (isNew(step) && step < count) finishCell();
    step = next;
    if (next < int(plan.replay) || next >= count) return;
    heard.emplace_back();
    shown = {};
    place = ids[std::size_t(plan.cells[std::size_t(next)])];
    changed = true;
    listener.cellStarts(place);
}

void Runner::finishCell() {
    charts.take(shown);
    changed = true;
    flush();
    finished.push_back(place);
}

void Runner::flush() {
    if (!changed) return;
    changed = false;
    listener.outputChanged(place, std::make_shared<const Output>(shown));
}

void Runner::look() {
    flush();
    if (now != State::running || !process || !process->inputOpen() || !reads || !isNew(step) || !failure.empty()) return;
    const int waits = process->waitsForInput();
    // Elsewhere, silence for a moment is the only sign.
    if (waits == 0 || wxGetUTCTimeMillis() - lastSign < (waits > 0 ? 40 : 400)) return;
    now = State::waiting;
    listener.waitsForInput(true);
}

bool Runner::answer(const std::optional<std::string> &line) {
    if (now != State::waiting) return false;
    now = State::running;
    if (!heard.empty()) heard.back().push_back(line);
    if (line) shown.typed.push_back({shown.text.size(), *line + "\n"});
    changed = true;
    lastSign = wxGetUTCTimeMillis();
    listener.waitsForInput(false);
    if (line) process->write(*line + "\n");
    else process->closeInput();
    return true;
}

void Runner::fail(const std::string &message) {
    if (failure.empty()) failure = message;
    if (process) process->kill();
}

void Runner::stop() {
    if (now == State::idle) return;
    stopped = true;
    if (process) process->kill();
}

void Runner::note(const std::string &text) {
    shown.note += (shown.note.empty() ? "" : "\n") + text;
    changed = true;
}

void Runner::programEnds(int status) {
    timer.Stop();
    if (!stopped && failure.empty()) {
        try {
            streams->end();
        } catch (const std::exception &problem) {
            fail(problem.what());
        }
        show(outputText.read("", true), false);
        show(errorText.read("", true), true);
    }
    const int count = int(plan.steps.size());
    if (stopped) {
        note("Stopped.");
        return finish(false);
    }
    if (failure.empty()) failure = crashOf(status);
    if (!failure.empty()) {
        const std::size_t start = shown.text.size();
        shown.text += "\n" + failure;
        shown.error = true;
        shown.errors.push_back({start, shown.text.size()});
        changed = true;
        return finish(false);
    }
    const bool complete = step >= count;
    if (!complete && isNew(step)) charts.take(shown);
    if (status != 0) note("The program ended with exit code " + std::to_string(status) + ".");
    else if (!complete)
        note(free ? "The program ended early, so the session is as it was before this cell."
                  : "The program ended before the last cell finished.");
    if (status == 0 && complete && free) {
        steps = plan.steps;
        times += bytesOf(folder + separator + "new-times");
        traces.resize(plan.replay);
        traces.insert(traces.end(), heard.begin(), heard.end());
    }
    finish(status == 0 && complete);
}

void Runner::finish(bool good) {
    timer.Stop();
    process.reset();
    now = State::idle;
    flush();
    if (!good && !finished.empty() && finished.back() == place) finished.pop_back();
    toolchain.reset();
    // Windows can still hold a program that just ended. It goes with the rest.
    wxFileName::Rmdir(folder, wxPATH_RMDIR_RECURSIVE);
    folder.clear();
    listener.runEnds(finished);
}

} // namespace clover
