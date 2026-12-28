// What people can choose for notebooks. The compiler and its options are the
// ones of Code::Blocks.
#pragma once
#include <functional>
#include <wx/string.h>

class cbConfigurationPanel;
class wxWindow;

namespace clover {

struct Settings {
    // Such as c17. Empty for what Code::Blocks or the project says.
    wxString cStandard, cppStandard;
    wxString compilerOptions, linkerOptions;
    // What main gets.
    wxString arguments;
};
Settings readSettings();
cbConfigurationPanel *settingsPanel(wxWindow *parent);

} // namespace clover
