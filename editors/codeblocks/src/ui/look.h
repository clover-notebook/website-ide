// The colors and fonts of notebooks, which are the ones of Code::Blocks.
#pragma once
#include <wx/colour.h>
#include <wx/font.h>

class wxWindow;

class cbStyledTextCtrl;

namespace clover {

enum class Language;

struct Look {
    // Of the editor
    wxFont code;
    wxColour background, text;
    // Of its margin
    wxColour margin, marginText;
    // Lines around things, and the one of the active cell
    wxColour line, active;
    wxColour faint, error;
    bool dark = false;
    // Of one line of code, in pixels
    int lineHeight = 16;
};
/** Reads them from the settings of the editor. */
Look readLook(wxWindow *window);
/** Makes an editor look and work as the ones of Code::Blocks do. */
void applyStyles(cbStyledTextCtrl *editor, Language language);
/** Mixes two colors. */
wxColour between(const wxColour &from, const wxColour &to, double amount);

} // namespace clover
