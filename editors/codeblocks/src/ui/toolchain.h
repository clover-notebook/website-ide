// How Code::Blocks compiles a notebook: with the compiler and the options of
// its project, or the default compiler outside of one.
#pragma once
#include "../core/notebook.h"
#include <memory>
#include <vector>
#include <wx/utils.h>

class Compiler;
class CompilerCommandGenerator;
class cbProject;
class ProjectBuildTarget;

namespace clover {

/** The folder with our headers and sources, and with what is built. It is there until the plugin ends. */
const wxString &workFolder();
void removeWorkFolder();

class Toolchain {
public:
    /** Throws std::runtime_error, with a text for the user, if there is no compiler that can do this. */
    Toolchain(const wxString &notebook, Language language);
    ~Toolchain();

    wxString name() const;
    /** A command that makes an object file of the notebook. */
    wxString compile(const wxString &source, const wxString &object) const;
    /** The same for a C source of ours. */
    wxString compileOwn(const wxString &source, const wxString &object, const wxString &defines) const;
    /** Whether programs get the C++ library of GCC. */
    bool hasLibstdcxx() const;
    wxString link(const std::vector<wxString> &objects, const wxString &program, bool clocks) const;
    /** Where the commands run, and with which environment. */
    wxExecuteEnv environment() const;

    /** The name of the compiler that a notebook gets, or empty. Quick. */
    static wxString nameFor(const wxString &notebook);

private:
    wxString command(int kind, const wxString &file, const wxString &object, const wxString &program,
                     const wxString &before, const wxString &after) const;

    const wxString notebook;
    const Language language;
    Compiler *compiler = nullptr;
    cbProject *project = nullptr;
    ProjectBuildTarget *target = nullptr;
    std::unique_ptr<CompilerCommandGenerator> generator;
};

} // namespace clover
