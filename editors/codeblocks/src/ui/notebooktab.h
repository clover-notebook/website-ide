// A notebook in a tab of Code::Blocks.
#pragma once
#include "../core/history.h"
#include "cellview.h"
#include "runner.h"
#include <editorbase.h>
#include <map>
#include <wx/datetime.h>
#include <wx/scrolwin.h>

class wxChoice;

class wxStaticText;
class wxToolBar;

namespace clover {

class NotebookTab : public EditorBase, private CellOwner, private RunListener {
public:
    /** `path` has the contents of `notebook`, unless `isNew`. */
    NotebookTab(const wxString &path, Notebook notebook, bool isNew);
    ~NotebookTab() override;

    /** Opens a file in a tab. False if it isn't a notebook, after saying why. */
    static bool open(const wxString &path);
    static void create(Language language);
    /** The notebook in the active tab, if there is one. */
    static NotebookTab *active();
    static bool isNotebook(const wxString &path);

    // For the menus and buttons of Code::Blocks
    bool running() const { return runner.state() != Runner::State::idle; }
    void runActive();
    void runAll();
    void stop() { runner.stop(); }
    void restyle();
    /** Asks what to do if another program changed the file. */
    void checkFile();
    void projectChanged();

    bool GetModified() const override { return modified; }
    void SetModified(bool is = true) override;
    bool Save() override;
    bool SaveAs() override;
    void Undo() override;
    void Redo() override;
    void ClearHistory() override;
    void Cut() override;
    void Copy() override;
    void Paste() override;
    void SelectAll() override;
    bool CanUndo() const override { return history.canUndo(); }
    bool CanRedo() const override { return history.canRedo(); }
    bool HasSelection() const override;
    bool CanPaste() const override;
    bool CanSelectAll() const override { return true; }
    void GotoLine(int line, bool center = true) override;

private:
    /** The running cell asks for no more input. */
    void endInput();
    // What a cell asks
    const Look &look() const override { return style; }
    Language language() const override { return notebook.language; }
    void activate(int id, bool focus) override;
    void sourceEdited(int id, const std::string &source, Edit kind) override;
    void runCell(int id, bool goOn) override;
    void stopRun() override { runner.stop(); }
    void leave(int id, int direction) override;
    void showMenu(int id) override;
    void showKinds(int id) override;
    void undo(bool redo) override { redo ? Redo() : Undo(); }
    bool answer(const std::optional<std::string> &line) override { return runner.answer(line); }
    void goToProblem(const std::string &line) override;
    void wheel(wxMouseEvent &event) override;
    void heightChanged() override;
    void reveal(int id, int top, int bottom) override;
    void selectionChanged() override {}

    // What a run tells
    void cellStarts(int id) override;
    void outputChanged(int id, std::shared_ptr<const Output> output) override;
    void waitsForInput(bool waits) override;
    void problemsFound(const std::vector<Problem> &problems, const std::vector<int> &ids) override;
    void runEnds(const std::vector<int> &ids) override;

    void createTools();
    void updateTools();
    void nameCompiler();
    /** Changes the notebook as one step that can be undone. */
    void change(const std::function<void()> &edit);
    /** Makes the screen show the notebook as it is now. */
    void refresh();
    void updateStates();
    void insert(CellKind kind, int position);
    void remove(int id);
    void move(int id, int by);
    void setKind(int id, CellKind kind);
    void clearOutputs();
    void restart();
    void run(int selected);
    void arrange(bool keepPlace = true);
    void place();

    int positionOf(int id) const;
    Cell *find(int id);
    CellView *viewOf(int id) const;
    cbStyledTextCtrl *currentText() const;

    Notebook notebook;
    History history;
    Runner runner;
    Look style;
    bool modified = false, isNew = false, asking = false, arranging = false, checking = false;
    wxDateTime fileTime;
    int current = 0, runs = 0, runningCell = 0;
    std::map<int, int> numbers;
    // The cells as they were when the run began.
    std::map<int, std::string> ran;

    wxToolBar *tools = nullptr;
    wxChoice *order = nullptr;
    wxStaticText *compiler = nullptr;
    wxScrolledCanvas *page = nullptr;
    std::vector<CellView *> views;
    std::vector<int> tops;
};

} // namespace clover
