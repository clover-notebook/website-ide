#include "outputpanel.h"
#include "../core/messages.h"
#include "chartview.h"
#include "text.h"
#include <sdk.h>
#ifndef CB_PRECOMP
#include <globals.h>
#endif
#include <algorithm>
#include <cbstyledtextctrl.h>
#include <wx/button.h>
#include <wx/dcbuffer.h>
#include <wx/filedlg.h>
#include <wx/image.h>
#include <wx/menu.h>
#include <wx/mstream.h>
#include <wx/settings.h>
#include <wx/sizer.h>
#include <wx/sound.h>
#include <wx/stattext.h>
#include <wx/textctrl.h>
#include <wx/wfstream.h>

namespace clover {

namespace {

enum { normalStyle, errorStyle, typedStyle };
// More lines than this scroll inside of the output.
constexpr int mostLines = 24;

struct Piece {
    std::string text;
    int style;
};
/** The text of an output with what the user typed, in the order it happened. */
std::vector<Piece> piecesOf(const Output &output) {
    std::vector<std::size_t> cuts{0, output.text.size()};
    for (const auto &range : output.errors) {
        cuts.push_back(range.first);
        cuts.push_back(range.second);
    }
    for (const auto &typed : output.typed) cuts.push_back(typed.first);
    std::sort(cuts.begin(), cuts.end());
    cuts.erase(std::unique(cuts.begin(), cuts.end()), cuts.end());
    std::vector<Piece> pieces;
    for (std::size_t i = 0; i < cuts.size(); ++i) {
        for (const auto &typed : output.typed)
            if (typed.first == cuts[i]) pieces.push_back({typed.second, typedStyle});
        if (i + 1 == cuts.size()) break;
        // A file only says that there was an error, not where.
        bool error = output.errors.empty() && output.error;
        for (const auto &range : output.errors) error = error || (cuts[i] >= range.first && cuts[i] < range.second);
        pieces.push_back({output.text.substr(cuts[i], cuts[i + 1] - cuts[i]), error ? errorStyle : normalStyle});
    }
    return pieces;
}

void saveFile(wxWindow *parent, const wxString &name, const wxString &kinds, const std::string &bytes) {
    wxFileDialog dialog(parent, _("Save"), "", name, kinds, wxFD_SAVE | wxFD_OVERWRITE_PROMPT);
    if (dialog.ShowModal() != wxID_OK) return;
    wxFileOutputStream file(dialog.GetPath());
    if (!file.IsOk() || !file.WriteAll(bytes.data(), bytes.size()))
        cbMessageBox(_("The file could not be saved. Is there another place for it?"), _("Save"), wxICON_ERROR);
}

class PicturePanel : public wxPanel {
public:
    PicturePanel(wxWindow *parent, const Picture &from, const Look &look)
        : wxPanel(parent), look(look), title(fromUtf8(from.title)), png(bytesValue(from.png)) {
        wxMemoryInputStream stream(png.data(), png.size());
        image.LoadFile(stream, wxBITMAP_TYPE_PNG);
        SetBackgroundStyle(wxBG_STYLE_PAINT);
        Bind(wxEVT_PAINT, &PicturePanel::onPaint, this);
        Bind(wxEVT_CONTEXT_MENU, [this](wxContextMenuEvent &) {
            wxMenu menu;
            const int id = menu.Append(wxID_ANY, _("Save picture..."))->GetId();
            if (GetPopupMenuSelectionFromUser(menu) == id)
                saveFile(this, "picture.png", _("PNG pictures (*.png)|*.png"), png);
        });
    }
    wxSize fitted(int width) const {
        if (!image.IsOk()) return wxSize(width, 0);
        // Small ones grow by whole steps, so that their pixels stay sharp.
        double scale = 1;
        while (image.GetWidth() * (scale + 1) <= 256 && image.GetHeight() * (scale + 1) <= 256) ++scale;
        scale = std::min(scale * FromDIP(100) / 100.0, std::min(double(width) / image.GetWidth(), FromDIP(480) / double(image.GetHeight())));
        return wxSize(std::max(1, int(image.GetWidth() * scale)),
                      std::max(1, int(image.GetHeight() * scale)) + (title.empty() ? 0 : GetCharHeight() + FromDIP(6)));
    }

private:
    void onPaint(wxPaintEvent &) {
        wxAutoBufferedPaintDC dc(this);
        dc.SetBackground(look.background);
        dc.Clear();
        const int above = title.empty() ? 0 : GetCharHeight() + FromDIP(6);
        dc.SetFont(GetFont());
        dc.SetTextForeground(look.text);
        if (above) dc.DrawText(title, 0, 0);
        const wxSize size(GetClientSize().x, GetClientSize().y - above);
        if (!image.IsOk() || size.x < 1 || size.y < 1) return;
        if (!bitmap.IsOk() || bitmap.GetSize() != size)
            bitmap = wxBitmap(image.Scale(size.x, size.y, size.x > image.GetWidth() ? wxIMAGE_QUALITY_NEAREST : wxIMAGE_QUALITY_HIGH));
        dc.DrawBitmap(bitmap, 0, above, true);
    }
    const Look look;
    const wxString title;
    const std::string png;
    wxImage image;
    wxBitmap bitmap;
};

class SoundPanel : public wxPanel {
public:
    SoundPanel(wxWindow *parent, const Sound &from, const Look &look) : wxPanel(parent), wav(from.wav) {
        SetBackgroundColour(look.background);
        auto *row = new wxBoxSizer(wxHORIZONTAL);
        auto *play = new wxButton(this, wxID_ANY, _("Play"), wxDefaultPosition, wxDefaultSize, wxBU_EXACTFIT);
        auto *keep = new wxButton(this, wxID_ANY, _("Save..."), wxDefaultPosition, wxDefaultSize, wxBU_EXACTFIT);
        auto *name = new wxStaticText(this, wxID_ANY, from.title.empty() ? _("Sound") : fromUtf8(from.title));
        name->SetForegroundColour(look.text);
        row->Add(play);
        row->Add(keep, 0, wxLEFT, FromDIP(4));
        row->Add(name, 0, wxLEFT | wxALIGN_CENTER_VERTICAL, FromDIP(8));
        SetSizer(row);
        play->Bind(wxEVT_BUTTON, [this](wxCommandEvent &) {
            wxSound::Stop();
            if (!sound.IsOk()) sound.Create(wav.size(), wav.data());
            if (!sound.IsOk() || !sound.Play(wxSOUND_ASYNC))
                cbMessageBox(_("This computer could not play the sound. You can save it and open it in another program."),
                             _("Sound"), wxICON_INFORMATION);
        });
        keep->Bind(wxEVT_BUTTON,
                   [this](wxCommandEvent &) { saveFile(this, "sound.wav", _("WAV sounds (*.wav)|*.wav"), wav); });
    }

private:
    const std::string wav;
    wxSound sound;
};

} // namespace

OutputPanel::OutputPanel(wxWindow *parent, const Look &look, Actions actions)
    : wxPanel(parent, wxID_ANY, wxDefaultPosition, wxSize(10, 10), wxBORDER_NONE), look(look), actions(std::move(actions)) {
    SetBackgroundStyle(wxBG_STYLE_PAINT);
    Bind(wxEVT_PAINT, &OutputPanel::onPaint, this);
    Bind(wxEVT_CONTEXT_MENU, [this](wxContextMenuEvent &) { this->actions.menu(); });
}

void OutputPanel::onPaint(wxPaintEvent &) {
    wxAutoBufferedPaintDC dc(this);
    dc.SetBackground(look.background);
    dc.Clear();
    if (remark.empty()) return;
    dc.SetFont(GetFont());
    dc.SetTextForeground(look.faint);
    dc.DrawText(remark, FromDIP(4), remarkAt);
}

void OutputPanel::show(const std::shared_ptr<const Output> &output, bool stale) {
    wxString said = output ? fromUtf8(output->note) : wxString();
    if (output && stale && !output->empty()) said += (said.empty() ? "" : "\n") + _("Previous output. Run the cell to refresh it.");
    if (output == now && said == remark) return;
    const bool samePictures = output && now && output->charts.size() == now->charts.size() &&
                              output->series.size() == now->series.size() &&
                              output->pictures.size() == now->pictures.size() &&
                              output->sounds.size() == now->sounds.size();
    const bool sameOutput = output == now;
    now = output;
    remark = said;
    if (!sameOutput) {
        showText(output.get());
        if (!samePictures) showMedia(output.get());
    }
    Refresh();
}

void OutputPanel::showText(const Output *output) {
    const std::vector<Piece> pieces = output ? piecesOf(*output) : std::vector<Piece>();
    std::string all;
    for (const Piece &piece : pieces) all += piece.text;
    if (all.empty() && !text) return;
    if (!text) {
        text = new cbStyledTextCtrl(this, wxID_ANY, wxDefaultPosition, wxSize(10, 10), wxBORDER_NONE);
        text->SetUndoCollection(false);
        text->StyleSetFont(wxSCI_STYLE_DEFAULT, look.code);
        text->StyleSetBackground(wxSCI_STYLE_DEFAULT, look.background);
        text->StyleSetForeground(wxSCI_STYLE_DEFAULT, look.text);
        text->StyleClearAll();
        text->StyleSetForeground(errorStyle, look.error);
        text->StyleSetForeground(typedStyle, look.active);
        text->StyleSetBold(typedStyle, true);
        text->SetLexer(wxSCI_LEX_CONTAINER);
        for (int margin = 0; margin < 5; ++margin) text->SetMarginWidth(margin, 0);
        text->SetMarginLeft(FromDIP(4));
        text->SetScrollWidth(1);
        text->SetScrollWidthTracking(true);
        text->SetCaretStyle(wxSCI_CARETSTYLE_INVISIBLE);
        text->SetEndAtLastLine(true);
        text->UsePopUp(false);
        text->SetReadOnly(true);
        text->Bind(wxEVT_MOUSEWHEEL, [this](wxMouseEvent &event) {
            const bool scrolls = text->GetLineCount() > mostLines && text->HasFocus();
            if (scrolls && !event.ControlDown()) event.Skip();
            else actions.wheel(event);
        });
        text->Bind(wxEVT_SET_FOCUS, [this](wxFocusEvent &event) {
            actions.focused();
            event.Skip();
        });
        text->Bind(wxEVT_LEFT_DCLICK, [this](wxMouseEvent &event) {
            const int line = text->LineFromPosition(text->PositionFromPoint(event.GetPosition()));
            event.Skip();
            actions.lineChosen(toUtf8(text->GetLine(line)));
        });
        text->Bind(wxEVT_CONTEXT_MENU, [this](wxContextMenuEvent &) { actions.menu(); });
    }
    text->SetReadOnly(false);
    std::size_t known = shown.size();
    if (all.size() < known || all.compare(0, known, shown) != 0) {
        text->ClearAll();
        known = 0;
    }
    const bool follows = text->GetFirstVisibleLine() + text->LinesOnScreen() >= text->GetLineCount() - 1;
    if (all.size() > known) text->AppendTextRaw(all.data() + known, int(all.size() - known));
    std::size_t at = 0;
    for (const Piece &piece : pieces) {
        const std::size_t end = at + piece.text.size();
        if (end > known) {
            const std::size_t from = std::max(at, known);
            text->StartStyling(int(from));
            text->SetStyling(int(end - from), piece.style);
        }
        at = end;
    }
    text->SetReadOnly(true);
    shown = std::move(all);
    longest = 0;
    std::size_t start = 0;
    for (std::size_t i = 0; i <= shown.size(); ++i)
        if (i == shown.size() || shown[i] == '\n') {
            longest = std::max(longest, int(i - start));
            start = i + 1;
        }
    follow = follows;
}

void OutputPanel::showMedia(const Output *output) {
    for (const auto &one : media) one.first->Destroy();
    media.clear();
    if (!output) return;
    if (!output->series.empty()) {
        // Points without a chart of their own come first.
        Chart lines;
        lines.lines = output->series;
        media.push_back({new ChartPanel(this, lines, look), wxSize()});
    }
    for (const Chart &chart : output->charts) media.push_back({new ChartPanel(this, chart, look), wxSize()});
    for (const Picture &picture : output->pictures) media.push_back({new PicturePanel(this, picture, look), wxSize()});
    for (const Sound &sound : output->sounds) media.push_back({new SoundPanel(this, sound, look), wxSize()});
    for (const auto &one : media) one.first->Bind(wxEVT_MOUSEWHEEL, [this](wxMouseEvent &event) { actions.wheel(event); });
}

void OutputPanel::askForInput(bool ask) {
    if (ask && !input) {
        input = new wxPanel(this);
        input->SetBackgroundColour(look.background);
        auto *row = new wxBoxSizer(wxHORIZONTAL);
        auto *label = new wxStaticText(input, wxID_ANY, _("Input:"));
        label->SetForegroundColour(look.text);
        line = new wxTextCtrl(input, wxID_ANY, "", wxDefaultPosition, wxDefaultSize, wxTE_PROCESS_ENTER);
        line->SetFont(look.code);
        auto *send = new wxButton(input, wxID_ANY, _("Send"));
        auto *end = new wxButton(input, wxID_ANY, _("End of input"));
        end->SetToolTip(_("Tells the program that nothing more comes (Ctrl+D or Ctrl+Z in a terminal)"));
        row->Add(label, 0, wxALIGN_CENTER_VERTICAL | wxLEFT, FromDIP(4));
        row->Add(line, 1, wxEXPAND | wxLEFT, FromDIP(6));
        row->Add(send, 0, wxEXPAND | wxLEFT, FromDIP(4));
        row->Add(end, 0, wxEXPAND | wxLEFT, FromDIP(4));
        input->SetSizer(row);
        const auto answer = [this](wxCommandEvent &) {
            // What is typed ahead stays until the program asks for it.
            if (actions.answer(toUtf8(line->GetValue()))) line->Clear();
        };
        line->Bind(wxEVT_TEXT_ENTER, answer);
        send->Bind(wxEVT_BUTTON, answer);
        end->Bind(wxEVT_BUTTON, [this](wxCommandEvent &) { actions.answer(std::nullopt); });
    }
    if (!input || input->IsShown() == ask) {
        if (ask && line) line->SetFocus();
        if (!input) return;
    }
    input->Show(ask);
    actions.resized();
    if (ask) line->SetFocus();
}

bool OutputPanel::inputHasFocus() const { return input && input->IsShown() && line->HasFocus(); }

int OutputPanel::arrange(int width) {
    int y = 0;
    const int gap = FromDIP(4);
    if (text && !shown.empty()) {
        // The empty line after the last break is not worth its room.
        const int lines = std::max(1, text->GetLineCount() - (shown.back() == '\n' ? 1 : 0));
        const int each = text->TextHeight(0), letter = std::max(1, text->TextWidth(wxSCI_STYLE_DEFAULT, "M"));
        const bool wide = longest * letter > width - FromDIP(12);
        text->SetUseHorizontalScrollBar(wide);
        text->SetUseVerticalScrollBar(lines > mostLines);
        const int height = std::min(lines, mostLines) * each + FromDIP(2) +
                           (wide ? wxSystemSettings::GetMetric(wxSYS_HSCROLL_Y, this) : 0);
        text->SetSize(0, y + gap, width, height);
        text->Show();
        // All of it, or the newest lines while the program runs
        if (lines <= mostLines) text->SetFirstVisibleLine(0);
        else if (follow) text->SetFirstVisibleLine(text->GetLineCount());
        y += gap + height;
    } else if (text) text->Hide();
    for (auto &one : media) {
        wxSize size;
        if (auto *picture = dynamic_cast<PicturePanel *>(one.first)) size = picture->fitted(width - 2 * gap);
        else if (dynamic_cast<ChartPanel *>(one.first)) size = wxSize(width - 2 * gap, ChartPanel::heightFor(this));
        else size = wxSize(width - 2 * gap, one.first->GetBestSize().y);
        one.first->SetSize(gap, y + 2 * gap, size.x, size.y);
        y += 2 * gap + size.y;
    }
    if (input && input->IsShown()) {
        const int height = input->GetBestSize().y;
        input->SetSize(0, y + gap, std::min(width, FromDIP(620)), height);
        input->Layout();
        y += gap + height;
    }
    if (!remark.empty()) {
        remarkAt = y + gap;
        y += gap + GetCharHeight() * int(remark.Freq('\n') + 1) + FromDIP(2);
    }
    return y;
}

cbStyledTextCtrl *OutputPanel::textWithFocus() const { return text && text->HasFocus() ? text : nullptr; }

} // namespace clover
