#include "settings.h"
#include <sdk.h>
#ifndef CB_PRECOMP
#include <configmanager.h>
#include <manager.h>
#include <wx/choice.h>
#include <wx/sizer.h>
#include <wx/statbox.h>
#include <wx/stattext.h>
#include <wx/textctrl.h>
#endif
#include <configurationpanel.h>

namespace clover {

namespace {

const char *const cStandards[] = {"", "c99", "gnu99", "c11", "gnu11", "c17", "gnu17", "c23", "gnu23"};
const char *const cppStandards[] = {"",      "c++11", "gnu++11", "c++14", "gnu++14", "c++17",  "gnu++17",
                                    "c++20", "gnu++20", "c++23", "gnu++23", "c++26", "gnu++26"};

ConfigManager *store() { return Manager::Get()->GetConfigManager("notebooks"); }

class SettingsPanel : public cbConfigurationPanel {
public:
    explicit SettingsPanel(wxWindow *parent) {
        Create(parent);
        const Settings now = readSettings();
        auto *all = new wxBoxSizer(wxVERTICAL);

        auto *compile = new wxStaticBoxSizer(wxVERTICAL, this, _("Compiler"));
        wxWindow *box = compile->GetStaticBox();
        auto *text = new wxStaticText(box, wxID_ANY,
                                      _("Notebooks use the compiler and options of their project, or the default "
                                        "compiler outside of a project. What you choose here is added."));
        text->Wrap(FromDIP(460));
        compile->Add(text, 0, wxALL, 6);
        auto *grid = new wxFlexGridSizer(2, 6, 8);
        grid->AddGrowableCol(1);
        c = choice(box, grid, _("C standard:"), cStandards, WXSIZEOF(cStandards), now.cStandard);
        cpp = choice(box, grid, _("C++ standard:"), cppStandards, WXSIZEOF(cppStandards), now.cppStandard);
        compiler = field(box, grid, _("Compiler options:"), now.compilerOptions);
        linker = field(box, grid, _("Linker options:"), now.linkerOptions);
        compile->Add(grid, 0, wxEXPAND | wxALL, 6);
        all->Add(compile, 0, wxEXPAND | wxALL, 8);

        auto *run = new wxStaticBoxSizer(wxVERTICAL, this, _("Running"));
        auto *more = new wxFlexGridSizer(2, 6, 8);
        more->AddGrowableCol(1);
        arguments = field(run->GetStaticBox(), more, _("Program arguments:"), now.arguments);
        run->Add(more, 0, wxEXPAND | wxALL, 6);
        all->Add(run, 0, wxEXPAND | wxLEFT | wxRIGHT | wxBOTTOM, 8);
        SetSizerAndFit(all);
    }

    wxString GetTitle() const override { return _("C and C++ notebooks"); }
    wxString GetBitmapBaseName() const override { return "generic-plugin"; }
    void OnApply() override {
        store()->Write("/c_standard", wxString(cStandards[c->GetSelection()]));
        store()->Write("/cpp_standard", wxString(cppStandards[cpp->GetSelection()]));
        store()->Write("/compiler_options", compiler->GetValue());
        store()->Write("/linker_options", linker->GetValue());
        store()->Write("/arguments", arguments->GetValue());
    }
    void OnCancel() override {}

private:
    static void label(wxWindow *box, wxSizer *grid, const wxString &name) {
        grid->Add(new wxStaticText(box, wxID_ANY, name), 0, wxALIGN_CENTER_VERTICAL);
    }
    static wxChoice *choice(wxWindow *box, wxSizer *grid, const wxString &name, const char *const *values,
                            std::size_t count, const wxString &now) {
        label(box, grid, name);
        auto *made = new wxChoice(box, wxID_ANY);
        for (std::size_t i = 0; i < count; ++i) {
            made->Append(i ? wxString(values[i]) : _("As set for the compiler"));
            if (now == values[i]) made->SetSelection(int(i));
        }
        if (made->GetSelection() == wxNOT_FOUND) made->SetSelection(0);
        grid->Add(made, 0);
        return made;
    }
    static wxTextCtrl *field(wxWindow *box, wxSizer *grid, const wxString &name, const wxString &now) {
        label(box, grid, name);
        auto *made = new wxTextCtrl(box, wxID_ANY, now);
        grid->Add(made, 0, wxEXPAND);
        return made;
    }

    wxChoice *c, *cpp;
    wxTextCtrl *compiler, *linker, *arguments;
};

} // namespace

Settings readSettings() {
    ConfigManager *from = store();
    return {from->Read("/c_standard"), from->Read("/cpp_standard"), from->Read("/compiler_options"),
            from->Read("/linker_options"), from->Read("/arguments")};
}

cbConfigurationPanel *settingsPanel(wxWindow *parent) { return new SettingsPanel(parent); }

} // namespace clover
