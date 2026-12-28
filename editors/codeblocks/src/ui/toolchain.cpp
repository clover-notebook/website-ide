#include "toolchain.h"
#include "../resources.h"
#include "settings.h"
#include "text.h"
#include <sdk.h>
#ifndef CB_PRECOMP
#include <cbproject.h>
#include <compiler.h>
#include <compilerfactory.h>
#include <macrosmanager.h>
#include <manager.h>
#include <projectmanager.h>
#endif
#include <compilercommandgenerator.h>
#include <stdexcept>
#include <wx/ffile.h>
#include <wx/filename.h>
#include <wx/stdpaths.h>
#include <wx/tokenzr.h>

namespace clover {

namespace {

wxString folder;
const wxString separator = wxFileName::GetPathSeparator();

wxString quoted(const wxString &path) { return "\"" + path + "\""; }

struct Place {
    Compiler *compiler = nullptr;
    cbProject *project = nullptr;
    ProjectBuildTarget *target = nullptr;
};

/** Which compiler, project and target a notebook belongs to. */
Place placeOf(const wxString &notebook) {
    Place place;
    ProjectManager *projects = Manager::Get()->GetProjectManager();
    cbProject *project = projects->FindProjectForFile(notebook, nullptr, false, false);
    if (!project) {
        // Also one that is only in the folder of the open project.
        project = projects->GetActiveProject();
        if (project) {
            const wxString base = wxFileName::DirName(project->GetBasePath()).GetPathWithSep();
            if (!notebook.StartsWith(base)) project = nullptr;
        }
    }
    if (project) {
        ProjectBuildTarget *target = project->GetBuildTarget(project->GetActiveBuildTarget());
        // A virtual target, such as All, stands for others.
        if (!target) target = project->GetBuildTarget(project->GetFirstValidBuildTargetName());
        if (target && target->GetTargetType() != ttCommandsOnly && target->SupportsCurrentPlatform())
            if (Compiler *compiler = CompilerFactory::GetCompiler(target->GetCompilerID()))
                return {compiler, project, target};
    }
    place.compiler = CompilerFactory::GetDefaultCompiler();
    return place;
}

/** The folders of a compiler, the ones that Code::Blocks looks in. */
wxArrayString foldersOf(Compiler *compiler) {
    wxArrayString folders;
    const auto add = [&](wxString path) {
        Manager::Get()->GetMacrosManager()->ReplaceMacros(path);
        path.Trim().Trim(false);
        while (path.length() > 1 && (path.Last() == '/' || path.Last() == '\\')) path.RemoveLast();
        if (!path.empty() && wxFileName::DirExists(path)) folders.Add(path);
    };
    if (!compiler->GetMasterPath().empty()) {
        add(compiler->GetMasterPath() + separator + "bin");
        add(compiler->GetMasterPath());
    }
    for (const wxString &path : compiler->GetExtraPaths()) add(path);
    return folders;
}

// Older versions only know a new standard by its first name, and newer ones
// still understand that name.
wxString standardOption(const wxString &name) {
    static const char *const early[][2] = {{"c23", "c2x"},     {"gnu23", "gnu2x"},     {"c++23", "c++2b"},
                                           {"gnu++23", "gnu++2b"}, {"c++26", "c++2c"}, {"gnu++26", "gnu++2c"}};
    if (name.empty()) return "";
    for (const auto &pair : early)
        if (name == pair[0]) return wxString(" -std=") + pair[1];
    return " -std=" + name;
}

} // namespace

const wxString &workFolder() {
    if (!folder.empty()) return folder;
    wxString made = wxFileName::CreateTempFileName(wxStandardPaths::Get().GetTempDir() + separator + "notebook-");
    if (made.empty()) throw std::runtime_error("The folder for temporary files can’t be used.");
    // Only the name was wanted.
    wxRemoveFile(made);
    if (!wxFileName::Mkdir(made + separator + "include", wxS_DIR_DEFAULT, wxPATH_MKDIR_FULL))
        throw std::runtime_error("The folder for temporary files can’t be used.");
    for (std::size_t i = 0; i < resourceCount; ++i) {
        wxFFile file(made + separator + wxString(resources[i].name), "wb");
        if (!file.IsOpened() || file.Write(resources[i].data, resources[i].size) != resources[i].size)
            throw std::runtime_error("There is no room for temporary files.");
    }
    folder = made;
    return folder;
}

void removeWorkFolder() {
    // It is ours alone, with a name that nothing else has.
    if (!folder.empty()) wxFileName::Rmdir(folder, wxPATH_RMDIR_RECURSIVE);
    folder.clear();
}

Toolchain::Toolchain(const wxString &notebook, Language language) : notebook(notebook), language(language) {
    const Place place = placeOf(notebook);
    compiler = place.compiler;
    project = place.project;
    target = place.target;
    if (!compiler)
        throw std::runtime_error("No compiler is set up. Choose one in Settings > Compiler.");
    if (compiler->GetSwitches().includeDirs != "-I" || compiler->GetSwitches().objectExtension != "o")
        throw std::runtime_error("Notebooks need GCC or Clang. The compiler here is " + toUtf8(compiler->GetName()) +
                                 ". Choose another in Settings > Compiler, or in the build options of the project.");
    const wxString program =
        language == Language::c ? compiler->GetPrograms().C : compiler->GetPrograms().CPP;
    wxString found = program;
    Manager::Get()->GetMacrosManager()->ReplaceMacros(found);
    if (!found.empty() && !wxFileName(found).IsAbsolute()) {
        wxPathList paths;
        for (const wxString &path : foldersOf(compiler)) paths.Add(path);
        paths.AddEnvList("PATH");
        found = paths.FindAbsoluteValidPath(found);
    }
    if (found.empty() || !wxFileExists(found))
        throw std::runtime_error(toUtf8(compiler->GetName()) + " has no program " + toUtf8(program) +
                                 " here. Check its folder in Settings > Compiler > Toolchain executables.");
    const wxString before = wxGetCwd();
    generator.reset(compiler->GetCommandGenerator(target ? project : nullptr));
    wxSetWorkingDirectory(before);
    if (!generator) throw std::runtime_error("The compiler can’t be used.");
}

Toolchain::~Toolchain() = default;

wxString Toolchain::name() const { return compiler->GetName(); }

wxString Toolchain::nameFor(const wxString &notebook) {
    Compiler *compiler = placeOf(notebook).compiler;
    return compiler ? compiler->GetName() : wxString();
}

wxString Toolchain::command(int kind, const wxString &file, const wxString &object, const wxString &program,
                            const wxString &before, const wxString &after) const {
    const CommandType type = CommandType(kind);
    wxString text = compiler->GetCommand(type, wxFileName(file).GetExt());
    // Of a project, this would be the program of the user.
    const wxFileName made(program);
    text.Replace("$exe_output", quoted(program));
    text.Replace("$exe_name", made.GetName());
    text.Replace("$exe_dir", made.GetPath());
    text.Replace("$exe_ext", made.GetExt());
    const wxString options = type == ctCompileObjectCmd ? "$options" : "$link_options";
    if (text.Contains(options)) text.Replace(options, before + " " + options + " " + after, false);
    else text += " " + after;
    CompilerCommandGenerator::Params params;
    params.target = target;
    params.file = quoted(file);
    // The generator gets several objects as one text, already in quotes.
    params.object = params.flatObject = object;
    params.hasCppFilesToLink = language == Language::cpp;
    CompilerCommandGenerator::Result result(&text);
    generator->GenerateCommandLine(result, params);
    if (text.empty()) throw std::runtime_error("The command of the compiler could not be made. Check its settings.");
    // Spaces at the start would be part of the name of the program.
    return text.Trim(false).Trim();
}

wxString Toolchain::compile(const wxString &source, const wxString &object) const {
    const Settings settings = readSettings();
    wxString options = standardOption(language == Language::c ? settings.cStandard : settings.cppStandard);
    options += " -g";
    // Cells become the inside of one function, where this says nothing of use.
    options += " -Wno-unused-variable -Wno-unused-but-set-variable -Wno-unused-function -Wno-shadow"
               " -fdiagnostics-color=never";
    // Every step of a session is inside the one before it.
    if (compiler->GetPrograms().C.Lower().Contains("clang")) options += " -fbracket-depth=2048";
    // Attributes that only mean something in WebAssembly.
    options += " -DCLOVER_NOTEBOOK \"-Dimport_module(name)=\" \"-Dimport_name(name)=\"";
    options += " -iquote " + quoted(wxFileName(notebook).GetPath());
    if (project) options += " -iquote " + quoted(wxFileName::DirName(project->GetBasePath()).GetPath());
    // Last, so that a header that is installed here wins.
    options += " -idirafter " + quoted(workFolder() + separator + "include");
    options += " " + settings.compilerOptions;
    return command(ctCompileObjectCmd, source, quoted(object), object, "", options);
}

wxString Toolchain::compileOwn(const wxString &source, const wxString &object, const wxString &defines) const {
    return command(ctCompileObjectCmd, source, quoted(object), object, "",
                   "-O1 -w -std=gnu11 " + defines + " -I" + quoted(workFolder() + separator + "include"));
}

bool Toolchain::hasLibstdcxx() const {
    return language == Language::cpp && !compiler->GetPrograms().C.Lower().Contains("clang");
}

wxString Toolchain::link(const std::vector<wxString> &objects, const wxString &program, bool clocks) const {
    wxString all;
    for (const wxString &object : objects) all += (all.empty() ? "" : " ") + quoted(object);
    wxString text = command(ctLinkConsoleExeCmd, "notebook." + wxString(language == Language::c ? "c" : "cpp"), all,
                            program, "", "");
    // As clockArguments of editors/cells/arguments.ts
    if (clocks) {
        wxString names = platform::windows ? "time _time64 clock __imp__time64 __imp_clock __imp_Sleep"
                                           : "time clock clock_gettime timespec_get gettimeofday nanosleep usleep sleep"
                                             " clock_nanosleep thrd_sleep _ZNSt3__16chrono12system_clock3nowEv"
                                             " _ZNSt3__16chrono12steady_clock3nowEv _ZNSt3__113random_deviceclEv";
        if (!platform::windows || hasLibstdcxx())
            names += " _ZNSt6chrono3_V212system_clock3nowEv _ZNSt6chrono3_V212steady_clock3nowEv"
                     " _ZNSt13random_device9_M_getvalEv";
        for (const wxString &name : wxStringTokenize(names)) text += " -Wl,--wrap=" + name;
    }
    text += " " + readSettings().linkerOptions;
    // C keeps its mathematics in a library of its own there.
    if (!platform::windows) text += " -lm";
    return text;
}

wxExecuteEnv Toolchain::environment() const {
    wxExecuteEnv made;
    made.cwd = project ? project->GetBasePath() : wxFileName(notebook).GetPath();
    wxGetEnvMap(&made.env);
    wxString path;
    for (const wxString &one : foldersOf(compiler)) path += one + wxPATH_SEP;
    // Windows writes it Path, and wants it only once.
    wxString key = "PATH", old;
    for (const auto &entry : made.env)
        if (entry.first.Upper() == "PATH") {
            key = entry.first;
            old = entry.second;
        }
    made.env[key] = path + old;
    // Messages in other languages could not be read.
    made.env["LC_ALL"] = "C";
    return made;
}

} // namespace clover
