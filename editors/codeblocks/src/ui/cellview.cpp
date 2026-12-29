#include "cellview.h"
#include "../core/markdown.h"
#include "text.h"
#include <sdk.h>
#ifndef CB_PRECOMP
#include <configmanager.h>
#include <manager.h>
#endif
#include <algorithm>
#include <cbstyledtextctrl.h>
#include <wx/dcbuffer.h>
#include <wx/html/htmlwin.h>
#include <wx/settings.h>

namespace clover {

namespace {

// The marks that Code::Blocks has for lines with mistakes. Both fit on one line.
constexpr int errorMark = 5, warningMark = 8;
constexpr int errorLine = 10, warningLine = 11;
enum { numberMargin, markMargin, changeMargin, foldMargin };

ConfigManager *editorSettings() { return Manager::Get()->GetConfigManager("editor"); }
wxString hex(const wxColour &color) { return color.GetAsString(wxC2S_HTML_SYNTAX); }

/** The events of the editor component have no type that Bind understands. */
wxEventTypeTag<wxScintillaEvent> ofEditor(wxEventType type) { return wxEventTypeTag<wxScintillaEvent>(type); }

std::string textOf(cbStyledTextCtrl *editor) {
    const wxCharBuffer bytes = editor->GetTextRaw();
    return std::string(bytes.data(), bytes.length());
}

/** Text cells are read, so a click opens links in the browser of the system. */
class Page : public wxHtmlWindow {
public:
    Page(wxWindow *parent) : wxHtmlWindow(parent, wxID_ANY, wxDefaultPosition, wxSize(10, 10), wxHW_SCROLLBAR_NEVER) {}
    void OnLinkClicked(const wxHtmlLinkInfo &link) override {
        const wxString to = link.GetHref();
        if (to.StartsWith("http://") || to.StartsWith("https://")) wxLaunchDefaultBrowser(to);
    }
};

} // namespace

CellView::CellView(wxWindow *parent, CellOwner &owner, int id)
    : wxPanel(parent, wxID_ANY, wxDefaultPosition, wxSize(10, 10), wxBORDER_NONE), owner(owner) {
    cell.id = id;
    SetBackgroundStyle(wxBG_STYLE_PAINT);
    Bind(wxEVT_PAINT, &CellView::onPaint, this);
    Bind(wxEVT_LEFT_DOWN, &CellView::onClick, this);
    Bind(wxEVT_MOTION, &CellView::onMove, this);
    Bind(wxEVT_LEAVE_WINDOW, &CellView::onMove, this);
    Bind(wxEVT_MOUSEWHEEL, [this](wxMouseEvent &event) { this->owner.wheel(event); });
    Bind(wxEVT_CONTEXT_MENU, [this](wxContextMenuEvent &) { this->owner.showMenu(this->id()); });
}

void CellView::show(const Cell &next) {
    const bool kindChanged = next.kind != cell.kind, sourceChanged = next.source != cell.source;
    const bool wasStale = stale;
    const auto before = cell.output;
    cell = next;
    stale = cell.output && cell.output->stale;
    if (awake) {
        if (kindChanged) {
            // The other kind has other colors and another page.
            if (cell.kind == CellKind::markdown) {
                createPage();
                edit(false);
            } else {
                createEditor();
                if (page) page->Hide();
                editor->Show();
            }
        }
        if (sourceChanged || kindChanged) setText();
    }
    if (cell.output && !output) {
        OutputPanel::Actions actions;
        const int id = cell.id;
        actions.resized = [this] { owner.heightChanged(); };
        actions.focused = [this, id] { owner.activate(id, false); };
        actions.answer = [this](const std::optional<std::string> &line) { return owner.answer(line); };
        actions.lineChosen = [this](const std::string &line) { owner.goToProblem(line); };
        actions.wheel = [this](wxMouseEvent &event) { owner.wheel(event); };
        actions.menu = [this, id] { owner.showMenu(id); };
        output = new OutputPanel(this, owner.look(), actions);
    }
    if (output && (before != cell.output || stale != wasStale)) output->show(cell.output, stale);
    if (kindChanged) Refresh();
}

void CellView::setState(bool isActive, bool isRunning, int newNumber) {
    if (active == isActive && running == isRunning && number == newNumber) return;
    // Only one cell has a selection, the one that Copy takes.
    if (active && !isActive && editor) {
        editor->SetEmptySelection(editor->GetCurrentPos());
        editor->BraceHighlight(-1, -1);
    }
    active = isActive;
    running = isRunning;
    number = newNumber;
    Refresh();
}

void CellView::askForInput(bool ask) {
    if (output) output->askForInput(ask);
}

bool CellView::inputHasFocus() const { return output && output->inputHasFocus(); }

void CellView::wake() {
    if (awake) return;
    awake = true;
    if (cell.kind == CellKind::markdown) {
        createPage();
        edit(false);
    } else createEditor();
    setText();
}

void CellView::createPage() {
    if (page) return;
    page = new Page(this);
    page->SetStandardFonts(GetFont().GetPointSize());
    page->SetBorders(0);
    page->Bind(wxEVT_MOUSEWHEEL, [this](wxMouseEvent &event) { owner.wheel(event); });
    page->Bind(wxEVT_LEFT_DOWN, [this](wxMouseEvent &event) {
        owner.activate(id(), false);
        event.Skip();
    });
    page->Bind(wxEVT_LEFT_DCLICK, [this](wxMouseEvent &) {
        edit(true);
        focus();
    });
    page->Bind(wxEVT_KEY_DOWN, &CellView::onKey, this);
    page->Bind(wxEVT_CONTEXT_MENU, [this](wxContextMenuEvent &) { owner.showMenu(id()); });
}

void CellView::createEditor() {
    if (editor) return styleEditor();
    editor = new cbStyledTextCtrl(this, wxID_ANY, wxDefaultPosition, wxSize(10, 10), wxBORDER_NONE);
    // The notebook has one history for all of its cells.
    editor->SetUndoCollection(false);
    for (const auto &key : {std::make_pair(int('Z'), wxSCI_KEYMOD_CTRL), std::make_pair(int('Y'), wxSCI_KEYMOD_CTRL),
                            std::make_pair(int('Z'), wxSCI_KEYMOD_CTRL | wxSCI_KEYMOD_SHIFT),
                            std::make_pair(int(wxSCI_KEY_ADD), wxSCI_KEYMOD_CTRL),
                            std::make_pair(int(wxSCI_KEY_SUBTRACT), wxSCI_KEYMOD_CTRL)})
        editor->CmdKeyClear(key.first, key.second);
    styleEditor();
    editor->UsePopUp(false);
    editor->SetModEventMask(wxSCI_MOD_INSERTTEXT | wxSCI_MOD_DELETETEXT);
    editor->Bind(ofEditor(wxEVT_SCI_MODIFIED), &CellView::onModified, this);
    editor->Bind(ofEditor(wxEVT_SCI_CHARADDED), &CellView::onChar, this);
    editor->Bind(ofEditor(wxEVT_SCI_UPDATEUI), &CellView::onUpdate, this);
    editor->Bind(wxEVT_CHAR_HOOK, &CellView::onShortcut, this);
    editor->Bind(wxEVT_KEY_DOWN, &CellView::onKey, this);
    editor->Bind(wxEVT_MOUSEWHEEL, [this](wxMouseEvent &event) { owner.wheel(event); });
    editor->Bind(wxEVT_CONTEXT_MENU, [this](wxContextMenuEvent &) { owner.showMenu(id()); });
    editor->Bind(wxEVT_SET_FOCUS, [this](wxFocusEvent &event) {
        owner.activate(id(), false);
        event.Skip();
    });
    editor->Bind(ofEditor(wxEVT_SCI_DWELLSTART), [this](wxScintillaEvent &event) {
        if (event.GetPosition() < 0) return;
        const int line = editor->LineFromPosition(event.GetPosition());
        wxString text;
        for (const Problem &problem : problems)
            if (problem.line - 1 == line) text += (text.empty() ? "" : "\n") + fromUtf8(problem.message);
        if (!text.empty()) editor->CallTipShow(event.GetPosition(), text);
    });
    editor->Bind(ofEditor(wxEVT_SCI_DWELLEND), [this](wxScintillaEvent &) { editor->CallTipCancel(); });
}

void CellView::styleEditor() {
    const Look &look = owner.look();
    applyStyles(editor, owner.language());
    if (cell.kind == CellKind::markdown) {
        editor->SetLexer(wxSCI_LEX_NULL);
        editor->ClearDocumentStyle();
    }
    // A cell ends with its last line, and the notebook scrolls instead.
    editor->SetUseVerticalScrollBar(false);
    editor->SetEndAtLastLine(true);
    editor->SetYCaretPolicy(wxSCI_CARET_EVEN, 0);
    editor->SetVisiblePolicy(wxSCI_CARET_EVEN, 0);
    editor->SetScrollWidth(1);
    editor->SetScrollWidthTracking(true);
    // Notebooks have \n in every file.
    editor->SetEOLMode(wxSCI_EOL_LF);
    editor->SetPasteConvertEndings(true);
    if (cell.kind == CellKind::markdown) editor->SetWrapMode(wxSCI_WRAP_WORD);
    editor->SetMarginWidth(changeMargin, 0);
    editor->SetMarginWidth(foldMargin, 0);
    editor->SetProperty("fold", "0");
    editor->IndicatorSetStyle(errorLine, wxSCI_INDIC_SQUIGGLE);
    editor->IndicatorSetForeground(errorLine, look.error);
    editor->IndicatorSetStyle(warningLine, wxSCI_INDIC_SQUIGGLE);
    editor->IndicatorSetForeground(warningLine, wxColour(0xd0, 0x90, 0x00));
    editor->SetCaretLineVisible(active && editorSettings()->ReadBool("/highlight_caret_line", false));
    fitMargins();
}

void CellView::fitMargins() {
    const bool code = cell.kind != CellKind::markdown;
    const bool numbers = code && editorSettings()->ReadBool("/show_line_numbers", true);
    const int digits = std::max<int>(2, int(std::to_string(editor->GetLineCount()).size()));
    editor->SetMarginWidth(numberMargin, numbers ? editor->TextWidth(wxSCI_STYLE_LINENUMBER, wxString('9', size_t(digits))) + FromDIP(6) : 0);
    // Room for a mark only while there is one.
    editor->SetMarginWidth(markMargin, code && !problems.empty() ? 16 : 0);
    editor->SetMarginLeft(FromDIP(4));
}

void CellView::setText() {
    if (page && cell.kind == CellKind::markdown) {
        const Look &look = owner.look();
        MarkdownColors colors;
        colors.text = toUtf8(hex(look.text));
        colors.background = toUtf8(hex(look.background));
        colors.link = toUtf8(hex(look.dark ? wxColour(0x7a, 0xb8, 0xff) : wxSystemSettings::GetColour(wxSYS_COLOUR_HOTLIGHT)));
        colors.code = toUtf8(hex(between(look.background, look.text, 0.08)));
        colors.line = toUtf8(hex(look.line));
        page->SetPage(fromUtf8(markdownToHtml(cell.source.empty() ? "*Empty text cell. Click it twice to write.*" : cell.source, colors)));
        pageWidth = 0;
    }
    if (!editor) return;
    const std::string now = textOf(editor);
    if (now == cell.source) return;
    replacing = true;
    // Only the part in between changed, so the caret can stay near it.
    std::size_t start = 0, end = 0;
    const std::string &next = cell.source;
    while (start < now.size() && start < next.size() && now[start] == next[start]) ++start;
    while (end < now.size() - start && end < next.size() - start && now[now.size() - 1 - end] == next[next.size() - 1 - end]) ++end;
    // Not in the middle of a character
    while (start && (next.size() > start ? (next[start] & 0xc0) == 0x80 : false)) --start;
    while (end && (next[next.size() - end] & 0xc0) == 0x80) --end;
    editor->SetTargetStart(int(start));
    editor->SetTargetEnd(int(now.size() - end));
    editor->ReplaceTarget(fromUtf8(next.substr(start, next.size() - end - start)));
    if (editor->HasFocus()) editor->GotoPos(int(next.size() - end));
    replacing = false;
    fitMargins();
}

void CellView::restyle() {
    if (editor) styleEditor();
    if (output) {
        // It has its colors from when it was made.
        output->Destroy();
        output = nullptr;
        const Cell now = cell;
        cell.output = nullptr;
        show(now);
    }
    setText();
    Refresh();
}

void CellView::edit(bool on) {
    if (cell.kind != CellKind::markdown) return;
    if (on) {
        createEditor();
        setText();
        editor->Show();
        if (page) page->Hide();
    } else {
        createPage();
        const bool focused = editor && editor->HasFocus();
        setText();
        page->Show();
        if (editor) editor->Hide();
        if (focused) page->SetFocus();
    }
    owner.heightChanged();
}

bool CellView::editing() const { return editor && editor->IsShown(); }

int CellView::editorHeight(int width) {
    const Look &look = owner.look();
    const int border = 2 * FromDIP(3);
    if (!editor || !editor->IsShown()) {
        if (page && page->IsShown() && page->GetInternalRepresentation()) {
            if (pageWidth != width) {
                page->SetSize(width, 10);
                page->GetInternalRepresentation()->Layout(width);
                pageWidth = width;
            }
            return page->GetInternalRepresentation()->GetHeight() + FromDIP(4);
        }
        return int(std::count(cell.source.begin(), cell.source.end(), '\n') + 1) * look.lineHeight + border;
    }
    int lines = 0;
    if (editor->GetWrapMode() == wxSCI_WRAP_NONE) lines = editor->GetLineCount();
    else {
        // Lines only wrap once the editor has its width.
        if (editor->GetSize().x != width) editor->SetSize(width, editor->GetSize().y);
        for (int i = 0; i < editor->GetLineCount(); ++i) lines += std::max(1, editor->WrapCount(i));
    }
    int height = lines * editor->TextHeight(0) + border;
    if (editor->GetWrapMode() == wxSCI_WRAP_NONE) {
        int longest = 0;
        for (int i = 0; i < editor->GetLineCount(); ++i) longest = std::max(longest, editor->LineLength(i));
        int margins = FromDIP(12);
        for (int i = 0; i < 4; ++i) margins += editor->GetMarginWidth(i);
        const bool wide = longest * std::max(1, editor->TextWidth(wxSCI_STYLE_DEFAULT, "M")) > width - margins;
        editor->SetUseHorizontalScrollBar(wide);
        if (wide) height += wxSystemSettings::GetMetric(wxSYS_HSCROLL_Y, this);
    }
    return height;
}

int CellView::heightFor(int width) {
    const int inside = std::max(FromDIP(80), width - left() - FromDIP(12));
    codeHeight = editorHeight(inside);
    const int edge = FromDIP(1), pad = FromDIP(3);
    if (editor && editor->IsShown())
        editor->SetSize(left() + edge, above() + pad, inside - 2 * edge, codeHeight - 2 * pad);
    if (page && page->IsShown()) page->SetSize(left() + FromDIP(4), above(), inside, codeHeight);
    int height = above() + codeHeight;
    if (output) {
        const int needs = output->arrange(inside);
        output->SetSize(left(), height, inside, needs);
        output->Show(needs > 0);
        height += needs;
    }
    return height;
}

void CellView::focus(bool atEnd) {
    wake();
    if (cell.kind == CellKind::markdown && !editing()) {
        page->SetFocus();
        return;
    }
    editor->SetFocus();
    if (atEnd) editor->GotoPos(editor->GetLength());
}

void CellView::goTo(int line, int column) {
    wake();
    if (cell.kind == CellKind::markdown) edit(true);
    const int start = editor->PositionFromLine(std::max(0, line - 1));
    editor->SetFocus();
    editor->GotoPos(std::min(start + std::max(0, column - 1), editor->GetLineEndPosition(std::max(0, line - 1))));
}

void CellView::setProblems(const std::vector<Problem> &next) {
    if (problems.empty() && next.empty()) return;
    problems = next;
    markProblems();
}

void CellView::markProblems() {
    if (!editor) return;
    fitMargins();
    editor->MarkerDeleteAll(errorMark);
    editor->MarkerDeleteAll(warningMark);
    for (int which : {errorLine, warningLine}) {
        editor->SetIndicatorCurrent(which);
        editor->IndicatorClearRange(0, editor->GetLength());
    }
    for (const Problem &problem : problems) {
        if (problem.severity == Problem::Severity::note || problem.line < 1 || problem.line > editor->GetLineCount()) continue;
        const bool error = problem.severity == Problem::Severity::error;
        editor->MarkerAdd(problem.line - 1, error ? errorMark : warningMark);
        const int start = editor->PositionFromLine(problem.line - 1);
        const int from = std::min(start + std::max(0, problem.column - 1), editor->GetLineEndPosition(problem.line - 1));
        int end = editor->WordEndPosition(from, true);
        if (end <= from) end = from + 1;
        editor->SetIndicatorCurrent(error ? errorLine : warningLine);
        editor->IndicatorFillRange(from, end - from);
    }
}

cbStyledTextCtrl *CellView::textWithFocus() const {
    if (editor && editor->HasFocus()) return editor;
    return output ? output->textWithFocus() : nullptr;
}

void CellView::onModified(wxScintillaEvent &event) {
    if (replacing) return;
    // Every new line is a step of its own for Undo.
    const bool lineBreak = event.GetText().find('\n') != wxString::npos;
    cell.source = textOf(editor);
    if (event.GetLinesAdded()) CallAfter([this] {
        fitMargins();
        owner.heightChanged();
    });
    using Edit = CellOwner::Edit;
    owner.sourceEdited(id(), cell.source,
                       completing ? Edit::follows : lineBreak || event.GetLength() > 1 ? Edit::step : Edit::typing);
}

void CellView::onChar(wxScintillaEvent &event) {
    if (cell.kind == CellKind::markdown) return;
    completing = true;
    complete(wxChar(event.GetKey()));
    completing = false;
}

void CellView::complete(wxChar typed) {
    ConfigManager *settings = editorSettings();
    const int position = editor->GetCurrentPos(), line = editor->LineFromPosition(position);
    if (typed == '\n' && line > 0 && settings->ReadBool("/auto_indent", true)) {
        int indent = editor->GetLineIndentation(line - 1);
        const wxString before = editor->GetLine(line - 1).Trim();
        const bool opens = !before.empty() && before.Last() == '{', smart = settings->ReadBool("/smart_indent", true);
        const int step = editor->GetTabWidth();
        const bool closes = editor->GetCharAt(position) == '}';
        if (opens && smart) indent += step;
        editor->SetLineIndentation(line, indent);
        editor->GotoPos(editor->GetLineIndentPosition(line));
        if (opens && closes && smart) {
            // The brace that closes gets a line of its own.
            const int here = editor->GetCurrentPos();
            editor->InsertText(here, "\n");
            editor->SetLineIndentation(line + 1, indent - step);
            editor->GotoPos(here);
        }
        return;
    }
    if (typed == '}' && settings->ReadBool("/smart_indent", true) &&
        editor->GetLineIndentPosition(line) == position - 1) {
        const int open = editor->BraceMatch(position - 1);
        if (open >= 0) {
            editor->SetLineIndentation(line, editor->GetLineIndentation(editor->LineFromPosition(open)));
            editor->GotoPos(editor->GetLineEndPosition(line));
        }
    }
    if (settings->ReadBool("/brace_completion", true)) editor->DoBraceCompletion(typed);
}

void CellView::onUpdate(wxScintillaEvent &event) {
    event.Skip();
    const int position = editor->GetCurrentPos();
    const auto brace = [&](int at) {
        const int c = at >= 0 ? editor->GetCharAt(at) : 0;
        return c == '(' || c == ')' || c == '[' || c == ']' || c == '{' || c == '}';
    };
    const int at = brace(position) ? position : brace(position - 1) ? position - 1 : -1;
    if (at < 0 || !editor->HasFocus()) editor->BraceHighlight(-1, -1);
    else {
        const int other = editor->BraceMatch(at);
        if (other < 0) editor->BraceBadLight(at);
        else editor->BraceHighlight(at, other);
    }
    if (editor->HasFocus()) {
        const int top = editor->GetPosition().y + editor->PointFromPosition(position).y;
        owner.reveal(id(), top, top + editor->TextHeight(0));
        owner.selectionChanged();
    }
}

/** Comes before the menus, which have some of these keys on Windows, and before the editor component. */
void CellView::onShortcut(wxKeyEvent &event) {
    const int key = event.GetKeyCode();
    if ((key == WXK_RETURN || key == WXK_NUMPAD_ENTER) && !event.AltDown() && event.ControlDown() != event.ShiftDown())
        owner.runCell(id(), event.ShiftDown());
    else if (event.ControlDown() && !event.AltDown() && (key == 'Z' || (key == 'Y' && !event.ShiftDown())))
        owner.undo(key == 'Y' || event.ShiftDown());
    else event.Skip();
}

void CellView::onKey(wxKeyEvent &event) {
    const int key = event.GetKeyCode();
    const bool plain = !event.HasAnyModifiers();
    if (!editing()) {
        if (plain && (key == WXK_UP || key == WXK_DOWN)) return owner.leave(id(), key == WXK_UP ? -1 : 1);
        if (plain && key == WXK_RETURN) {
            edit(true);
            return focus();
        }
        event.Skip();
        return;
    }
    if (plain && !editor->AutoCompActive() && editor->GetSelectionEmpty()) {
        const int line = editor->GetCurrentLine();
        if (key == WXK_UP && line == 0) return owner.leave(id(), -1);
        if (key == WXK_DOWN && line == editor->GetLineCount() - 1) return owner.leave(id(), 1);
        if (key == WXK_ESCAPE && cell.kind == CellKind::markdown) return edit(false);
    }
    event.Skip();
}

wxString CellView::kindName() const {
    if (cell.kind == CellKind::declarations) return _("Declarations");
    return cell.kind == CellKind::code && active ? _("Statements") : wxString();
}

wxRect CellView::runButton() const {
    return wxRect(FromDIP(3), above() + FromDIP(3), FromDIP(18), FromDIP(18));
}

wxRect CellView::kindLabel() const {
    const wxString name = kindName();
    if (name.empty()) return wxRect();
    const int width = GetTextExtent(name).x;
    return wxRect(GetClientSize().x - FromDIP(14) - width, 0, width + FromDIP(4), above());
}

void CellView::onPaint(wxPaintEvent &) {
    const Look &look = owner.look();
    wxAutoBufferedPaintDC dc(this);
    const wxSize size = GetClientSize();
    dc.SetBackground(look.background);
    dc.Clear();
    dc.SetPen(*wxTRANSPARENT_PEN);
    dc.SetBrush(look.margin);
    dc.DrawRectangle(0, 0, marginWidth(this), size.y);
    if (active) {
        dc.SetBrush(look.active);
        dc.DrawRectangle(0, above(), FromDIP(3), size.y - above());
    }
    if (cell.kind == CellKind::markdown && !editing()) return;
    dc.SetFont(GetFont());
    if (cell.kind != CellKind::markdown) {
        const wxString text = running ? wxString("[*]") : number ? wxString::Format("[%d]", number) : wxString("[ ]");
        dc.SetTextForeground(look.marginText);
        dc.DrawText(text, left() - FromDIP(12) - dc.GetTextExtent(text).x,
                    above() + FromDIP(3) + (look.lineHeight - dc.GetCharHeight()) / 2);
        if (active || hovered || running) {
            const wxRect at = runButton();
            const int inset = FromDIP(4);
            if (running) {
                dc.SetBrush(look.error);
                dc.DrawRectangle(at.Deflate(inset, inset));
            } else {
                const wxPoint corners[] = {{at.x + inset, at.y + inset - 1},
                                           {at.GetRight() - inset + 2, at.y + at.height / 2},
                                           {at.x + inset, at.GetBottom() - inset + 2}};
                dc.SetBrush(look.dark ? wxColour(0x50, 0xc0, 0x50) : wxColour(0x20, 0x98, 0x20));
                dc.DrawPolygon(3, corners);
            }
        }
        const wxString kind = kindName();
        if (!kind.empty()) {
            dc.SetTextForeground(look.faint);
            dc.DrawText(kind, kindLabel().x + FromDIP(2), (above() - dc.GetCharHeight()) / 2);
        }
    }
    dc.SetBrush(*wxTRANSPARENT_BRUSH);
    dc.SetPen(wxPen(active ? look.active : look.line));
    dc.DrawRectangle(left(), above(), size.x - left() - FromDIP(12), codeHeight);
}

void CellView::onMove(wxMouseEvent &event) {
    const bool inside = !event.Leaving() || wxRect(GetSize()).Contains(ScreenToClient(wxGetMousePosition()));
    const bool hand = cell.kind != CellKind::markdown &&
                      (runButton().Contains(event.GetPosition()) || kindLabel().Contains(event.GetPosition()));
    SetCursor(hand ? wxCursor(wxCURSOR_HAND) : wxNullCursor);
    if (inside != hovered) {
        hovered = inside;
        RefreshRect(wxRect(0, 0, left(), GetSize().y));
    }
    event.Skip();
}

void CellView::onClick(wxMouseEvent &event) {
    const wxPoint at = event.GetPosition();
    owner.activate(id(), true);
    if (cell.kind == CellKind::markdown) return;
    if (runButton().Contains(at)) {
        if (running) owner.stopRun();
        else owner.runCell(id(), false);
    } else if (kindLabel().Contains(at)) owner.showKinds(id());
}

} // namespace clover
