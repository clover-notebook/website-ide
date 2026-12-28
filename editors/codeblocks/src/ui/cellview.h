// One cell on the screen: its number, its editor or its text, and its output.
#pragma once
#include "../core/problems.h"
#include "outputpanel.h"
#include <map>

class wxHtmlWindow;
class wxScintillaEvent;

namespace clover {

class CellView;

/** What a cell asks of its notebook. */
class CellOwner {
public:
    virtual ~CellOwner() = default;
    virtual const Look &look() const = 0;
    virtual Language language() const = 0;
    virtual void activate(int id, bool focus) = 0;
    enum class Edit { typing, step, follows };
    /** follows: the editor did it because of what was typed, so Undo takes back both. */
    virtual void sourceEdited(int id, const std::string &source, Edit kind) = 0;
    /** Enter with Ctrl, or with Shift to go on to the next cell. */
    virtual void runCell(int id, bool goOn) = 0;
    virtual void stopRun() = 0;
    virtual void leave(int id, int direction) = 0;
    virtual void showMenu(int id) = 0;
    virtual void showKinds(int id) = 0;
    virtual void undo(bool redo) = 0;
    virtual bool answer(const std::optional<std::string> &line) = 0;
    virtual void goToProblem(const std::string &line) = 0;
    virtual void wheel(wxMouseEvent &event) = 0;
    virtual void heightChanged() = 0;
    /** Scrolls until these pixels of a cell can be seen. */
    virtual void reveal(int id, int top, int bottom) = 0;
    virtual void selectionChanged() = 0;
};

class CellView : public wxPanel {
public:
    CellView(wxWindow *parent, CellOwner &owner, int id);

    static int marginWidth(const wxWindow *window) { return window->FromDIP(56); }
    int id() const { return cell.id; }
    CellKind kind() const { return cell.kind; }
    /** Shows a cell as it is now. */
    void show(const Cell &cell);
    void setState(bool active, bool running, int number);
    void setProblems(const std::vector<Problem> &problems);
    void askForInput(bool ask);
    bool inputHasFocus() const;

    /** Creates the editor, which cells far from the screen don't have yet. */
    void wake();
    int heightFor(int width);
    void focus(bool atEnd = false);
    /** Text cells show their Markdown until somebody edits them. */
    void edit(bool on);
    bool editing() const;
    void goTo(int line, int column);

    /** The text that has the focus: the code or the output. */
    cbStyledTextCtrl *textWithFocus() const;
    cbStyledTextCtrl *code() const { return editor; }
    /** Reads the settings of the editor again. */
    void restyle();

private:
    void createEditor();
    void createPage();
    void setText();
    void styleEditor();
    void markProblems();
    void fitMargins();
    int editorHeight(int width);
    void onModified(wxScintillaEvent &event);
    void onChar(wxScintillaEvent &event);
    /** What the settings of the editor add to what is typed. */
    void complete(wxChar typed);
    void onShortcut(wxKeyEvent &event);
    void onKey(wxKeyEvent &event);
    void onUpdate(wxScintillaEvent &event);
    void onPaint(wxPaintEvent &);
    void onClick(wxMouseEvent &event);
    void onMove(wxMouseEvent &event);
    wxRect runButton() const;
    wxRect kindLabel() const;
    wxString kindName() const;
    int above() const { return FromDIP(18); }
    int left() const { return marginWidth(this) + FromDIP(8); }

    CellOwner &owner;
    Cell cell;
    cbStyledTextCtrl *editor = nullptr;
    wxHtmlWindow *page = nullptr;
    OutputPanel *output = nullptr;
    std::vector<Problem> problems;
    bool active = false, running = false, hovered = false, awake = false, stale = false;
    // While the text of the editor is replaced, its changes are not edits.
    bool completing = false;
    bool replacing = false;
    int number = 0;
    int codeHeight = 0;
    int pageWidth = 0;
};

} // namespace clover
