// What a cell showed: text, charts, pictures and sounds, and the line that a
// program waits for.
#pragma once
#include "../core/notebook.h"
#include "look.h"
#include <functional>
#include <wx/panel.h>

class cbStyledTextCtrl;
class wxTextCtrl;

namespace clover {

class OutputPanel : public wxPanel {
public:
    struct Actions {
        std::function<void()> resized;
        std::function<void()> focused;
        std::function<bool(const std::optional<std::string> &)> answer;
        // A line of the text that was clicked twice.
        std::function<void(const std::string &)> lineChosen;
        std::function<void(wxMouseEvent &)> wheel;
        std::function<void()> menu;
    };
    OutputPanel(wxWindow *parent, const Look &look, Actions actions);

    void show(const std::shared_ptr<const Output> &output, bool stale);
    void askForInput(bool ask);
    bool inputHasFocus() const;
    /** The height that it needs. It places its parts for this width. */
    int arrange(int width);
    /** The text control that has the focus, if any. */
    cbStyledTextCtrl *textWithFocus() const;

private:
    void showText(const Output *output);
    void showMedia(const Output *output);
    void onPaint(wxPaintEvent &);

    const Look look;
    const Actions actions;
    std::shared_ptr<const Output> now;
    cbStyledTextCtrl *text = nullptr;
    // The text as it is on show, to add only what is new.
    std::string shown;
    int longest = 0;
    // Whether the end of a long text was on show before more came.
    bool follow = false;
    std::vector<std::pair<wxWindow *, wxSize>> media;
    wxPanel *input = nullptr;
    wxTextCtrl *line = nullptr;
    wxString remark;
    int remarkAt = 0;
};

} // namespace clover
