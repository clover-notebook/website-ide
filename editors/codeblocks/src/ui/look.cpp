#include "look.h"
#include "../core/notebook.h"
#include <sdk.h>
#ifndef CB_PRECOMP
#include <cbeditor.h>
#include <cbcolourmanager.h>
#include <configmanager.h>
#include <editormanager.h>
#include <manager.h>
#endif
#include <cbstyledtextctrl.h>
#include <editorcolourset.h>
#include <wx/dcclient.h>
#include <wx/settings.h>

namespace clover {

wxColour between(const wxColour &from, const wxColour &to, double amount) {
    const auto part = [&](int a, int b) { return static_cast<unsigned char>(a + (b - a) * amount + 0.5); };
    return wxColour(part(from.Red(), to.Red()), part(from.Green(), to.Green()), part(from.Blue(), to.Blue()));
}

void applyStyles(cbStyledTextCtrl *editor, Language language) {
    cbEditor::ApplyStyles(editor);
    EditorColourSet *colors = Manager::Get()->GetEditorManager()->GetColourSet();
    if (!colors) return;
    const bool c = language == Language::c;
    colors->Apply(colors->GetLanguageForFilename(c ? "a.c" : "a.cpp"), editor, c, true);
}

Look readLook(wxWindow *window) {
    Look look;
    // An editor that nobody sees knows best what the settings come to.
    auto *editor = new cbStyledTextCtrl(window, wxID_ANY, wxPoint(-50, -50), wxSize(10, 10));
    editor->Hide();
    applyStyles(editor, Language::cpp);
    look.code = editor->StyleGetFont(wxSCI_STYLE_DEFAULT);
    look.background = editor->StyleGetBackground(wxSCI_STYLE_DEFAULT);
    look.text = editor->StyleGetForeground(wxSCI_STYLE_DEFAULT);
    look.margin = editor->StyleGetBackground(wxSCI_STYLE_LINENUMBER);
    look.marginText = editor->StyleGetForeground(wxSCI_STYLE_LINENUMBER);
    look.lineHeight = editor->TextHeight(0);
    editor->Destroy();
    look.dark = look.background.GetLuminance() < 0.5;
    look.line = between(look.background, look.text, 0.22);
    look.faint = between(look.background, look.text, 0.55);
    look.active = wxSystemSettings::GetColour(wxSYS_COLOUR_HIGHLIGHT);
    look.error = look.dark ? wxColour(0xff, 0x80, 0x78) : wxColour(0xc0, 0x00, 0x00);
    return look;
}

} // namespace clover
