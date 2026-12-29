#include "notebooktab.h"
#include "text.h"
#include <sdk.h>
#ifndef CB_PRECOMP
#include <cbeditor.h>
#include <cbproject.h>
#include <configmanager.h>
#include <editormanager.h>
#include <filefilters.h>
#include <globals.h>
#include <logmanager.h>
#include <manager.h>
#include <projectfile.h>
#include <projectmanager.h>
#endif
#include <algorithm>
#include <cbauibook.h>
#include <cbstyledtextctrl.h>
#include <utility>
#include <wx/choice.h>
#include <wx/dcclient.h>
#include <wx/ffile.h>
#include <wx/filedlg.h>
#include <wx/filename.h>
#include <wx/menu.h>
#include <wx/sizer.h>
#include <wx/stattext.h>
#include <wx/toolbar.h>

namespace clover {

namespace {

enum Tool {
    toolRun = wxID_HIGHEST + 1,
    toolRunAll,
    toolStop,
    toolRestart,
    toolCode,
    toolText,
    toolClear,
    // Only in menus
    toolInsertCodeAbove,
    toolInsertCodeBelow,
    toolInsertTextBelow,
    toolStatements,
    toolDeclarations,
    toolToText,
    toolUp,
    toolDown,
    toolDelete,
    toolUndo,
    toolRedo,
    toolCut,
    toolCopy,
    toolPaste
};

/** A picture that Code::Blocks has for the same thing. */
wxBitmapBundle picture(const wxString &archive, const wxString &name) {
    return cbLoadBitmapBundle(ConfigManager::GetDataFolder() + "/" + archive + ".zip#zip:/images/", name, 16);
}

Language languageOf(const wxString &path) {
    return path.Lower().EndsWith(".cppcnb") ? Language::cpp : Language::c;
}

/** The part of the tab that scrolls. It moves the cells itself, see place(). */
class Page : public wxScrolledCanvas {
public:
    explicit Page(wxWindow *parent)
        : wxScrolledCanvas(parent, wxID_ANY, wxDefaultPosition, wxDefaultSize, wxVSCROLL | wxTAB_TRAVERSAL | wxBORDER_NONE) {}
    bool ShouldScrollToChildOnFocus(wxWindow *) override { return false; }
};

} // namespace

NotebookTab::NotebookTab(const wxString &path, Notebook opened, bool isNew)
    : EditorBase(reinterpret_cast<wxWindow *>(Manager::Get()->GetEditorManager()->GetNotebook()), path),
      notebook(std::move(opened)), runner(*this), isNew(isNew) {
    if (notebook.cells.empty()) notebook.cells.push_back({newId(), CellKind::code, "", nullptr});
    style = readLook(this);
    createTools();
    page = new Page(this);
    page->SetBackgroundColour(style.background);
    page->SetScrollRate(0, 1);
    page->EnableScrolling(false, false);
    page->Bind(wxEVT_SIZE, [this](wxSizeEvent &event) {
        event.Skip();
        arrange();
    });
    for (const auto &type : {wxEVT_SCROLLWIN_TOP, wxEVT_SCROLLWIN_BOTTOM, wxEVT_SCROLLWIN_LINEUP, wxEVT_SCROLLWIN_LINEDOWN,
                             wxEVT_SCROLLWIN_PAGEUP, wxEVT_SCROLLWIN_PAGEDOWN, wxEVT_SCROLLWIN_THUMBTRACK,
                             wxEVT_SCROLLWIN_THUMBRELEASE})
        page->Bind(type, [this](wxScrollWinEvent &event) {
            event.Skip();
            CallAfter([this] { place(); });
        });
    page->Bind(wxEVT_MOUSEWHEEL, [this](wxMouseEvent &event) { wheel(event); });
    page->Bind(wxEVT_PAINT, [this](wxPaintEvent &) {
        // The margin goes on below the last cell.
        wxPaintDC dc(page);
        dc.SetPen(*wxTRANSPARENT_PEN);
        dc.SetBrush(style.margin);
        dc.DrawRectangle(0, 0, CellView::marginWidth(this), page->GetClientSize().y);
    });
    // Below the last cell, a click goes to its end.
    page->Bind(wxEVT_LEFT_DOWN, [this](wxMouseEvent &) {
        activate(views.back()->id(), false);
        views.back()->focus(true);
    });
    auto *all = new wxBoxSizer(wxVERTICAL);
    all->Add(tools, 0, wxEXPAND);
    all->Add(page, 1, wxEXPAND);
    SetSizer(all);
    current = notebook.cells[0].id;
    refresh();
    nameCompiler();
    if (isNew) SetModified(true);
    else fileTime = wxFileName(path).GetModificationTime();
    Layout();
    CallAfter([this] {
        if (CellView *view = viewOf(current)) view->focus();
    });
}

NotebookTab::~NotebookTab() = default;

bool NotebookTab::isNotebook(const wxString &path) {
    const wxString name = path.Lower();
    return name.EndsWith(".ccnb") || name.EndsWith(".cppcnb");
}

NotebookTab *NotebookTab::active() {
    return dynamic_cast<NotebookTab *>(Manager::Get()->GetEditorManager()->GetActiveEditor());
}

bool NotebookTab::open(const wxString &path) {
    EditorManager *editors = Manager::Get()->GetEditorManager();
    if (EditorBase *already = editors->IsOpen(path)) {
        already->Activate();
        return true;
    }
    wxFFile file(path, "rb");
    std::string contents;
    const wxFileOffset size = file.IsOpened() ? file.Length() : -1;
    if (size >= 0) {
        // Too large ones are refused by their size.
        contents.resize(std::size_t(std::min<wxFileOffset>(size, wxFileOffset(largestFile) + 1)));
        if (!contents.empty() && file.Read(&contents[0], contents.size()) != contents.size()) contents.clear();
    }
    if (size < 0 || (contents.empty() && size > 0)) {
        cbMessageBox(wxString::Format(_("%s could not be read. Is it still there?"), path), _("Notebook"), wxICON_ERROR);
        return false;
    }
    try {
        Notebook notebook;
        notebook.language = languageOf(path);
        // An empty file is a new notebook.
        if (!contents.empty()) notebook = readNotebook(contents, notebook.language);
        auto *tab = new NotebookTab(path, std::move(notebook), false);
        tab->Activate();
        return true;
    } catch (const std::exception &error) {
        const int answer = cbMessageBox(wxString::Format(_("%s can’t be opened as a notebook: %s\n\nOpen it as text instead?"),
                                                         wxFileName(path).GetFullName(), fromUtf8(error.what())),
                                        _("Notebook"), wxYES_NO | wxICON_QUESTION);
        return answer == wxID_YES && editors->Open(path);
    }
}

void NotebookTab::create(Language language) {
    static int count = 0;
    wxString folder;
    if (cbProject *project = Manager::Get()->GetProjectManager()->GetActiveProject()) folder = project->GetBasePath();
    else folder = Manager::Get()->GetConfigManager("app")->Read("/file_dialogs/save_file_as/directory", wxGetHomeDir());
    wxFileName name;
    do name.Assign(folder, wxString::Format("notebook%d.%s", ++count, language == Language::c ? "ccnb" : "cppcnb"));
    while (name.FileExists() || Manager::Get()->GetEditorManager()->IsOpen(name.GetFullPath()));
    Notebook notebook;
    notebook.language = language;
    auto *tab = new NotebookTab(name.GetFullPath(), std::move(notebook), true);
    tab->Activate();
}

// The bar above the cells

void NotebookTab::createTools() {
    tools = new wxToolBar(this, wxID_ANY, wxDefaultPosition, wxDefaultSize,
                          wxTB_HORIZONTAL | wxTB_FLAT | wxTB_NODIVIDER | wxTB_HORZ_TEXT);
    tools->SetToolBitmapSize(FromDIP(wxSize(16, 16)));
    const auto add = [this](int id, const wxString &label, const wxBitmapBundle &image, const wxString &help) {
        // Windows would turn some of the pictures into a gray spot.
        const wxBitmap shown = image.GetBitmapFor(tools);
        const wxBitmapBundle off = shown.IsOk() ? wxBitmapBundle(shown.ConvertToDisabled()) : wxBitmapBundle();
        tools->AddTool(id, label, image, off, wxITEM_NORMAL, help);
    };
    add(toolRun, "", picture("compiler", "run.png"), _("Run cell (Ctrl+Enter)"));
    add(toolRunAll, "", picture("compiler", "compilerun.png"), _("Run all cells"));
    add(toolStop, "", picture("compiler", "stop.png"), _("Stop"));
    add(toolRestart, "", picture("compiler", "rebuild.png"), _("Start over: the next cell knows nothing of the ones before"));
    tools->AddSeparator();
    add(toolCode, _("Code"), picture("resources", "filenew.png"), _("Add a code cell below this one"));
    add(toolText, _("Text"), picture("resources", "filenew.png"), _("Add a text cell below this one"));
    tools->AddSeparator();
    order = new wxChoice(tools, wxID_ANY);
    order->Append(_("Any order"));
    order->Append(_("Top to bottom"));
    order->SetToolTip(_("Any order: a cell goes on from the cells that ran before it.\n"
                        "Top to bottom: a cell always runs with all cells above it."));
    // Some themes only leave room for the first of them.
    order->SetMinSize(wxSize(order->GetTextExtent(_("Top to bottom")).x + FromDIP(52), -1));
    tools->AddControl(order);
    add(toolClear, "", picture("resources", "history_clear.png"), _("Clear all outputs"));
    tools->AddStretchableSpace();
    compiler = new wxStaticText(tools, wxID_ANY, "");
    compiler->SetToolTip(_("The compiler for this notebook. Settings > Compiler or the build options of the project change it."));
    tools->AddControl(compiler);
    tools->Realize();

    tools->Bind(wxEVT_TOOL, [this](wxCommandEvent &event) {
        const int at = positionOf(current);
        switch (event.GetId()) {
        case toolRun: return runActive();
        case toolRunAll: return runAll();
        case toolStop: return runner.stop();
        case toolRestart: return restart();
        case toolCode: return insert(CellKind::code, at + 1);
        case toolText: return insert(CellKind::markdown, at + 1);
        case toolClear: return clearOutputs();
        }
    });
    order->Bind(wxEVT_CHOICE, [this](wxCommandEvent &) {
        const Mode mode = order->GetSelection() ? Mode::topToBottom : Mode::free;
        if (mode == notebook.mode) return;
        change([&] { notebook.mode = mode; });
        runner.restart();
        numbers.clear();
        updateStates();
    });
}

void NotebookTab::updateTools() {
    const bool runs = running();
    bool outputs = false, code = false;
    for (const Cell &cell : notebook.cells) {
        outputs = outputs || cell.output;
        code = code || cell.kind != CellKind::markdown;
    }
    const int at = positionOf(current);
    tools->EnableTool(toolRun, !runs && at >= 0 && notebook.cells[std::size_t(at)].kind != CellKind::markdown);
    tools->EnableTool(toolRunAll, !runs && code);
    tools->EnableTool(toolStop, runs);
    tools->EnableTool(toolRestart, runs || runner.hasSession());
    tools->EnableTool(toolClear, !runs && outputs);
    order->Enable(!runs);
    order->SetSelection(notebook.mode == Mode::free ? 0 : 1);
}

void NotebookTab::nameCompiler() {
    const wxString name = Toolchain::nameFor(GetFilename()) + "  ";
    if (compiler->GetLabel() == name) return;
    compiler->SetLabel(name);
    tools->Realize();
}
void NotebookTab::projectChanged() { nameCompiler(); }

// The cells

int NotebookTab::positionOf(int id) const {
    for (std::size_t i = 0; i < notebook.cells.size(); ++i)
        if (notebook.cells[i].id == id) return int(i);
    return -1;
}
Cell *NotebookTab::find(int id) {
    const int at = positionOf(id);
    return at < 0 ? nullptr : &notebook.cells[std::size_t(at)];
}
CellView *NotebookTab::viewOf(int id) const {
    for (CellView *view : views)
        if (view->id() == id) return view;
    return nullptr;
}

void NotebookTab::change(const std::function<void()> &edit) {
    history.remember(notebook, current);
    const Notebook before = notebook;
    edit();
    markStale(before, notebook);
    SetModified(true);
    refresh();
}

void NotebookTab::refresh() {
    std::map<int, CellView *> known;
    for (CellView *view : views) known[view->id()] = view;
    views.clear();
    for (const Cell &cell : notebook.cells) {
        CellView *&view = known[cell.id];
        if (!view) view = new CellView(page, *this, cell.id);
        view->show(cell);
        views.push_back(view);
        view = nullptr;
    }
    for (const auto &old : known)
        if (old.second) {
            old.second->Hide();
            // One of its own events can be the reason that it goes.
            CallAfter([gone = old.second] { gone->Destroy(); });
        }
    if (positionOf(current) < 0) current = notebook.cells[0].id;
    updateStates();
    arrange();
}

void NotebookTab::updateStates() {
    for (CellView *view : views) {
        const auto number = numbers.find(view->id());
        view->setState(view->id() == current, view->id() == runningCell, number == numbers.end() ? 0 : number->second);
    }
    updateTools();
}

void NotebookTab::insert(CellKind kind, int position) {
    if (notebook.cells.size() >= mostCells) {
        cbMessageBox(wxString::Format(_("A notebook can have up to %d cells."), int(mostCells)), _("Notebook"), wxICON_INFORMATION);
        return;
    }
    const int id = newId();
    change([&] {
        notebook.cells.insert(notebook.cells.begin() + position, Cell{id, kind, "", nullptr});
        current = id;
    });
    CellView *view = viewOf(id);
    if (kind == CellKind::markdown) {
        view->wake();
        view->edit(true);
    }
    view->focus();
    reveal(id, 0, view->GetSize().y);
}

void NotebookTab::remove(int id) {
    const int at = positionOf(id);
    if (at < 0) return;
    change([&] {
        notebook.cells.erase(notebook.cells.begin() + at);
        // There is always a place to write.
        if (notebook.cells.empty()) notebook.cells.push_back({newId(), CellKind::code, "", nullptr});
        current = notebook.cells[std::min(std::size_t(at), notebook.cells.size() - 1)].id;
    });
    viewOf(current)->focus();
}

void NotebookTab::move(int id, int by) {
    const int from = positionOf(id), to = from + by;
    if (from < 0 || to < 0 || to >= int(notebook.cells.size())) return;
    change([&] { std::swap(notebook.cells[std::size_t(from)], notebook.cells[std::size_t(to)]); });
    viewOf(id)->focus();
    reveal(id, 0, viewOf(id)->GetSize().y);
}

void NotebookTab::setKind(int id, CellKind kind) {
    Cell *cell = find(id);
    if (!cell || cell->kind == kind) return;
    change([&] {
        cell->kind = kind;
        // It says nothing about the cell that it is now.
        if (kind == CellKind::markdown) cell->output.reset();
    });
    viewOf(id)->focus();
}

void NotebookTab::clearOutputs() {
    // An output is not an edit, so Undo doesn't bring it back.
    for (Cell &cell : notebook.cells) cell.output.reset();
    SetModified(true);
    refresh();
}

void NotebookTab::restart() {
    runner.restart();
    numbers.clear();
    runs = 0;
    updateStates();
}

void NotebookTab::activate(int id, bool focus) {
    if (id != current) {
        // A text cell that is left shows what it says.
        if (viewOf(current)) CallAfter([this, before = current] {
            CellView *view = viewOf(before);
            if (view && before != current && view->kind() == CellKind::markdown && view->editing()) view->edit(false);
        });
        current = id;
        updateStates();
    }
    if (focus)
        if (CellView *view = viewOf(id)) view->focus();
}

void NotebookTab::sourceEdited(int id, const std::string &source, Edit kind) {
    Cell *cell = find(id);
    if (!cell || cell->source == source) return;
    if (kind != Edit::follows)
        history.rememberTyping(notebook, id, kind == Edit::step, long(wxGetUTCTimeMillis().GetValue() & 0x7fffffff));
    const Notebook before = notebook;
    cell->source = source;
    markStale(before, notebook);
    for (std::size_t i = 0; i < views.size(); ++i)
        if (notebook.cells[i].output != before.cells[i].output || notebook.cells[i].id == id) views[i]->show(notebook.cells[i]);
    if (!modified) SetModified(true);
    heightChanged();
}

void NotebookTab::leave(int id, int direction) {
    const int to = positionOf(id) + direction;
    if (to < 0 || to >= int(views.size())) return;
    activate(views[std::size_t(to)]->id(), false);
    views[std::size_t(to)]->focus(direction < 0);
    if (!views[std::size_t(to)]->editing()) reveal(current, 0, views[std::size_t(to)]->GetSize().y);
}

void NotebookTab::showKinds(int id) {
    const Cell *cell = find(id);
    wxMenu menu;
    menu.AppendRadioItem(toolStatements, _("Statements, inside of main"));
    menu.AppendRadioItem(toolDeclarations, _("Declarations: functions, types and globals"));
    menu.Check(cell->kind == CellKind::code ? toolStatements : toolDeclarations, true);
    const int chosen = GetPopupMenuSelectionFromUser(menu);
    if (chosen == toolStatements) setKind(id, CellKind::code);
    if (chosen == toolDeclarations) setKind(id, CellKind::declarations);
}

void NotebookTab::showMenu(int id) {
    activate(id, false);
    const Cell *cell = find(id);
    const int at = positionOf(id);
    const bool code = cell->kind != CellKind::markdown;
    wxMenu menu;
    menu.Append(toolUndo, _("Undo"))->Enable(CanUndo());
    menu.Append(toolRedo, _("Redo"))->Enable(CanRedo());
    menu.AppendSeparator();
    menu.Append(toolCut, _("Cut"))->Enable(HasSelection() && CanPaste());
    menu.Append(toolCopy, _("Copy"))->Enable(HasSelection());
    menu.Append(toolPaste, _("Paste"))->Enable(CanPaste());
    menu.AppendSeparator();
    if (code) {
        menu.Append(toolRun, _("Run cell") + "\tCtrl+Enter")->Enable(!running());
        menu.AppendSeparator();
    }
    auto *insertMenu = new wxMenu;
    insertMenu->Append(toolInsertCodeAbove, _("Code above"));
    insertMenu->Append(toolInsertCodeBelow, _("Code below"));
    insertMenu->Append(toolInsertTextBelow, _("Text below"));
    menu.AppendSubMenu(insertMenu, _("Insert cell"));
    auto *kinds = new wxMenu;
    kinds->AppendRadioItem(toolStatements, _("Statements"));
    kinds->AppendRadioItem(toolDeclarations, _("Declarations"));
    kinds->AppendRadioItem(toolToText, _("Text"));
    kinds->Check(cell->kind == CellKind::code ? toolStatements : code ? toolDeclarations : toolToText, true);
    menu.AppendSubMenu(kinds, _("Cell type"));
    menu.Append(toolUp, _("Move cell up"))->Enable(at > 0);
    menu.Append(toolDown, _("Move cell down"))->Enable(at + 1 < int(notebook.cells.size()));
    menu.Append(toolDelete, _("Delete cell"));
    menu.AppendSeparator();
    menu.Append(toolClear, _("Clear output"))->Enable(cell->output && !running());
    switch (GetPopupMenuSelectionFromUser(menu)) {
    case toolUndo: return Undo();
    case toolRedo: return Redo();
    case toolCut: return Cut();
    case toolCopy: return Copy();
    case toolPaste: return Paste();
    case toolRun: return runActive();
    case toolInsertCodeAbove: return insert(CellKind::code, at);
    case toolInsertCodeBelow: return insert(CellKind::code, at + 1);
    case toolInsertTextBelow: return insert(CellKind::markdown, at + 1);
    case toolStatements: return setKind(id, CellKind::code);
    case toolDeclarations: return setKind(id, CellKind::declarations);
    case toolToText: return setKind(id, CellKind::markdown);
    case toolUp: return move(id, -1);
    case toolDown: return move(id, 1);
    case toolDelete: return remove(id);
    case toolClear:
        find(id)->output.reset();
        SetModified(true);
        return refresh();
    }
}

void NotebookTab::restyle() {
    style = readLook(this);
    page->SetBackgroundColour(style.background);
    for (CellView *view : views) view->restyle();
    arrange();
    page->Refresh();
}

// Where the cells are

void NotebookTab::heightChanged() {
    if (arranging) return;
    arranging = true;
    // Several changes in a row need only one new arrangement.
    CallAfter([this] {
        arranging = false;
        arrange();
    });
}

void NotebookTab::arrange(bool keepPlace) {
    if (!page || views.empty()) return;
    const int width = page->GetClientSize().x;
    if (width < 20) return;
    const int scrolled = page->GetViewStart().y;
    // The first cell on the screen stays where it is.
    CellView *anchor = nullptr;
    int offset = 0;
    if (keepPlace)
        for (CellView *view : views)
            if (view->GetPosition().y + view->GetSize().y > 0 && view->GetSize().y > 10) {
                anchor = view;
                offset = -view->GetPosition().y;
                break;
            }
    const auto before = std::exchange(tops, {0});
    int target = scrolled;
    for (CellView *view : views) {
        if (view == anchor && scrolled > 0) target = tops.back() + offset;
        const int height = view->heightFor(width);
        view->SetSize(width, height);
        tops.push_back(tops.back() + height);
    }
    // Some room to click below the last cell
    page->SetVirtualSize(width, tops.back() + FromDIP(60));
    if (target != scrolled) page->Scroll(0, target);
    place();
    // Windows moves cells with the picture that they had, also where another covered it.
    if (tops != before) page->Refresh();
    // A bar that came or went changes the width, and is heard as a new size.
}

void NotebookTab::place() {
    const int scrolled = page->GetViewStart().y, screen = page->GetClientSize().y;
    bool woke = false;
    for (std::size_t i = 0; i < views.size() && i + 1 < tops.size(); ++i) {
        const int height = tops[i + 1] - tops[i];
        const int y = tops[i] - scrolled;
        if (y + height > -screen && y < 2 * screen) {
            views[i]->wake();
            woke = woke || views[i]->heightFor(page->GetClientSize().x) != height;
        }
        // Windows far away would leave the range of coordinates of the system.
        views[i]->Move(0, std::max(-height - screen, std::min(y, 2 * screen)));
    }
    if (woke) heightChanged();
}

void NotebookTab::wheel(wxMouseEvent &event) {
    if (event.GetWheelAxis() != wxMOUSE_WHEEL_VERTICAL || !event.GetWheelDelta()) return;
    const int lines = std::max(1, event.GetLinesPerAction());
    const int by = event.GetWheelRotation() * lines * style.lineHeight / event.GetWheelDelta();
    page->Scroll(0, std::max(0, page->GetViewStart().y - by));
    place();
}

void NotebookTab::reveal(int id, int top, int bottom) {
    const int at = positionOf(id);
    if (at < 0 || std::size_t(at) >= tops.size()) return;
    const int from = tops[std::size_t(at)] + top, to = tops[std::size_t(at)] + bottom;
    const int scrolled = page->GetViewStart().y, screen = page->GetClientSize().y, margin = FromDIP(16);
    int next = scrolled;
    if (to + margin > scrolled + screen) next = to + margin - screen;
    if (from - margin < next) next = std::max(0, from - margin);
    if (next == scrolled) return;
    page->Scroll(0, next);
    place();
}

// Running

void NotebookTab::runActive() {
    const int at = positionOf(current);
    if (at < 0 || running()) return;
    if (notebook.cells[std::size_t(at)].kind == CellKind::markdown) {
        if (CellView *view = viewOf(current)) view->edit(false);
        return;
    }
    run(at);
}
void NotebookTab::runAll() { run(-1); }

void NotebookTab::runCell(int id, bool goOn) {
    activate(id, false);
    runActive();
    if (!goOn) return;
    const int next = positionOf(id) + 1;
    if (next < int(notebook.cells.size())) {
        activate(notebook.cells[std::size_t(next)].id, true);
        reveal(current, 0, viewOf(current)->GetSize().y);
    } else insert(CellKind::code, next);
}

void NotebookTab::run(int selected) {
    if (running()) return;
    ran.clear();
    for (const Cell &cell : notebook.cells) ran[cell.id] = cell.source;
    nameCompiler();
    try {
        runner.run(GetFilename(), notebook, selected);
    } catch (const std::exception &error) {
        cbMessageBox(fromUtf8(error.what()), _("Notebook"), wxICON_WARNING);
        return updateStates();
    }
    // A run from the top replaces every result.
    if (selected < 0 || notebook.mode == Mode::topToBottom) {
        numbers.clear();
        runs = 0;
        for (Cell &cell : notebook.cells)
            if (cell.output && !cell.output->stale) {
                auto old = std::make_shared<Output>(*cell.output);
                old->stale = true;
                cell.output = old;
                viewOf(cell.id)->show(cell);
            }
        heightChanged();
    }
    updateStates();
}

void NotebookTab::endInput() {
    CellView *view = viewOf(runningCell);
    if (!view) return;
    const bool focused = view->inputHasFocus();
    view->askForInput(false);
    if (focused) viewOf(current)->focus();
}

void NotebookTab::cellStarts(int id) {
    endInput();
    runningCell = id;
    updateStates();
}

void NotebookTab::outputChanged(int id, std::shared_ptr<const Output> output) {
    Cell *cell = find(id);
    if (!cell || cell->kind == CellKind::markdown) return;
    if (cell->source != ran[id]) {
        auto old = std::make_shared<Output>(*output);
        old->stale = true;
        output = old;
    }
    cell->output = std::move(output);
    viewOf(id)->show(*cell);
    if (!modified) SetModified(true);
    heightChanged();
}

void NotebookTab::waitsForInput(bool waits) {
    CellView *view = viewOf(runningCell);
    if (!view) return;
    // The row stays while the cell runs, as it can ask for more.
    if (!waits) return;
    view->askForInput(true);
    CallAfter([this, id = runningCell] {
        arrange();
        if (CellView *view = viewOf(id)) reveal(id, view->GetSize().y - FromDIP(60), view->GetSize().y);
    });
}

void NotebookTab::problemsFound(const std::vector<Problem> &problems, const std::vector<int> &ids) {
    std::map<int, std::vector<Problem>> byCell;
    for (const Problem &problem : problems)
        if (problem.cell >= 0 && problem.cell < int(ids.size())) byCell[ids[std::size_t(problem.cell)]].push_back(problem);
    for (CellView *view : views) {
        const Cell *cell = find(view->id());
        // Lines that changed since are not the ones it is about.
        view->setProblems(cell && cell->source == ran[view->id()] ? byCell[view->id()] : std::vector<Problem>());
    }
}

void NotebookTab::runEnds(const std::vector<int> &ids) {
    for (int id : ids) numbers[id] = ++runs;
    endInput();
    // Where it stopped, or else what the user works on, should be on the screen.
    const bool complete = !ids.empty() && ids.back() == runningCell;
    const int shown = complete ? current : runningCell;
    runningCell = 0;
    updateStates();
    const int at = positionOf(shown);
    const int top = at < 0 ? -1 : tops[std::size_t(at)] - page->GetViewStart().y;
    // A user who looks elsewhere isn’t interrupted when all went well.
    const bool inView = !complete || (top > -style.lineHeight && top < page->GetClientSize().y);
    CallAfter([this, inView, shown] {
        arrange();
        if (CellView *view = inView ? viewOf(shown) : nullptr) reveal(shown, 0, view->GetSize().y);
    });
}

void NotebookTab::goToProblem(const std::string &line) {
    Problem problem;
    if (!readProblem(line, problem)) return;
    if (problem.cell >= 0 && problem.cell < int(notebook.cells.size())) {
        const int id = notebook.cells[std::size_t(problem.cell)].id;
        activate(id, false);
        viewOf(id)->goTo(problem.line, problem.column);
        return;
    }
    // A header of the user
    const wxFileName file(fromUtf8(problem.file));
    if (!file.FileExists()) return;
    if (cbEditor *editor = Manager::Get()->GetEditorManager()->Open(file.GetFullPath()))
        editor->GotoLine(problem.line - 1);
}

// The file

void NotebookTab::SetModified(bool is) {
    modified = is;
    const wxString title = (is ? "*" : "") + wxFileName(GetFilename()).GetFullName();
    if (GetTitle() != title) SetTitle(title);
}

bool NotebookTab::Save() {
    if (!modified) return true;
    if (isNew) return SaveAs();
    // The message for a file that changed on the disk comes first.
    if (fileTime.IsValid() && wxFileExists(GetFilename()) && wxFileName(GetFilename()).GetModificationTime() != fileTime &&
        cbMessageBox(wxString::Format(_("%s was changed by another program since you opened it.\n\nReplace it with what is in this tab?"),
                                      GetFilename()),
                     _("Save file"), wxYES_NO | wxNO_DEFAULT | wxICON_WARNING) != wxID_YES)
        return false;
    const bool robust = Manager::Get()->GetConfigManager("app")->ReadBool("/environment/robust_save", true);
    if (!cbSaveToFile(GetFilename(), fromUtf8(writeNotebook(notebook)), wxFONTENCODING_UTF8, false, robust)) {
        cbMessageBox(wxString::Format(_("File %s could not be saved..."), GetFilename()), _("Error saving file"), wxICON_ERROR);
        return false;
    }
    fileTime = wxFileName(GetFilename()).GetModificationTime();
    SetModified(false);
    CodeBlocksEvent event(cbEVT_EDITOR_SAVE);
    event.SetEditor(this);
    event.SetString(GetFilename());
    Manager::Get()->ProcessEvent(event);
    return true;
}

bool NotebookTab::SaveAs() {
    const wxFileName name(GetFilename());
    const bool c = notebook.language == Language::c;
    wxFileDialog dialog(Manager::Get()->GetAppWindow(), _("Save file"), name.GetPath(), name.GetFullName(),
                        c ? _("C notebooks (*.ccnb)|*.ccnb") : _("C++ notebooks (*.cppcnb)|*.cppcnb"),
                        wxFD_SAVE | wxFD_OVERWRITE_PROMPT);
    if (dialog.ShowModal() != wxID_OK) return false;
    wxFileName next(dialog.GetPath());
    const wxString kind = c ? "ccnb" : "cppcnb";
    // The name decides about the language.
    if (next.GetExt().Lower() != kind) next.SetFullName(next.GetFullName() + "." + kind);
    // A file that already names C++ inside keeps doing it only in a .ccnb file.
    SetFilename(next.GetFullPath());
    m_Shortname = next.GetFullName();
    isNew = false;
    fileTime = wxDateTime();
    SetModified(true);
    nameCompiler();
    return Save();
}

void NotebookTab::checkFile() {
    if (checking || isNew || !fileTime.IsValid() || running()) return;
    const wxString path = GetFilename();
    if (!wxFileExists(path)) return;
    const wxDateTime now = wxFileName(path).GetModificationTime();
    if (now == fileTime) return;
    checking = true;
    // Asked once for each change.
    fileTime = now;
    const wxString question =
        wxString::Format(_("File %s is modified outside the IDE...\nDo you want to reload it%s?"), path,
                         modified ? _(" (you will lose any unsaved work)") : wxString());
    if (cbMessageBox(question, _("Reload file?"), wxICON_QUESTION | wxYES_NO) == wxID_YES) {
        try {
            wxFFile file(path, "rb");
            std::string contents(std::size_t(file.IsOpened() ? file.Length() : 0), '\0');
            if (contents.empty() || file.Read(&contents[0], contents.size()) != contents.size())
                throw std::runtime_error("The file could not be read.");
            Notebook next = readNotebook(contents, languageOf(path));
            if (next.cells.empty()) next.cells.push_back({newId(), CellKind::code, "", nullptr});
            history.remember(notebook, current);
            notebook = std::move(next);
            runner.restart();
            numbers.clear();
            refresh();
            SetModified(false);
        } catch (const std::exception &error) {
            cbMessageBox(fromUtf8(error.what()), _("Notebook"), wxICON_ERROR);
        }
    } else SetModified(true);
    checking = false;
}

// Editing

void NotebookTab::Undo() {
    if (!history.canUndo()) return;
    current = history.undo(notebook, current);
    SetModified(true);
    refresh();
    viewOf(current)->focus();
}
void NotebookTab::Redo() {
    if (!history.canRedo()) return;
    current = history.redo(notebook, current);
    SetModified(true);
    refresh();
    viewOf(current)->focus();
}
void NotebookTab::ClearHistory() { history.clear(); }

cbStyledTextCtrl *NotebookTab::currentText() const {
    CellView *view = viewOf(current);
    if (!view) return nullptr;
    if (cbStyledTextCtrl *text = view->textWithFocus()) return text;
    return view->kind() != CellKind::markdown || view->editing() ? view->code() : nullptr;
}
bool NotebookTab::HasSelection() const {
    const cbStyledTextCtrl *text = currentText();
    return text && !const_cast<cbStyledTextCtrl *>(text)->GetSelectionEmpty();
}
bool NotebookTab::CanPaste() const {
    cbStyledTextCtrl *text = currentText();
    return text && !text->GetReadOnly();
}
void NotebookTab::Cut() {
    if (cbStyledTextCtrl *text = currentText()) text->Cut();
}
void NotebookTab::Copy() {
    if (cbStyledTextCtrl *text = currentText()) text->Copy();
}
void NotebookTab::Paste() {
    if (cbStyledTextCtrl *text = currentText()) text->Paste();
}
void NotebookTab::SelectAll() {
    if (cbStyledTextCtrl *text = currentText()) text->SelectAll();
}
void NotebookTab::GotoLine(int line, bool) {
    if (CellView *view = viewOf(current)) view->goTo(line + 1, 1);
}

} // namespace clover
