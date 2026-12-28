#include "chartview.h"
#include "text.h"
#include <algorithm>
#include <cmath>
#include <wx/dcbuffer.h>
#include <wx/dcmemory.h>
#include <wx/filedlg.h>
#include <wx/graphics.h>
#include <wx/image.h>
#include <wx/menu.h>
#include <wx/msgdlg.h>
#include <wx/settings.h>

namespace clover {

namespace {

// The colors of Clover Notebook. On white, they are a little darker.
const wxColour seriesColors[] = {wxColour(0x5b, 0xde, 0xb0), wxColour(0xab, 0x94, 0xff), wxColour(0xf9, 0xaf, 0x68),
                                 wxColour(0x66, 0xbd, 0xfa), wxColour(0xf5, 0x7f, 0xa2), wxColour(0xe6, 0xd7, 0x64),
                                 wxColour(0x6c, 0xdf, 0xeb), wxColour(0xfd, 0x88, 0x6d)};
constexpr double legendHeight = 24;

/** Shortens a text until it fits. */
wxString fitted(wxGraphicsContext &to, const wxString &text, double room) {
    double width, height;
    to.GetTextExtent(text, &width, &height);
    if (width <= room) return text;
    wxString shorter = text;
    while (!shorter.empty()) {
        shorter.RemoveLast();
        to.GetTextExtent(shorter + wxString::FromUTF8("…"), &width, &height);
        if (width <= room) return shorter + wxString::FromUTF8("…");
    }
    return shorter;
}
enum class Align { left, center, right };
void write(wxGraphicsContext &to, const wxString &text, double x, double y, Align align, double room) {
    const wxString shown = fitted(to, text, room);
    double width, height;
    to.GetTextExtent(shown, &width, &height);
    to.DrawText(shown, align == Align::left ? x : align == Align::center ? x - width / 2 : x - width, y - height / 2);
}
void line(wxGraphicsContext &to, double x1, double y1, double x2, double y2) { to.StrokeLine(x1, y1, x2, y2); }

} // namespace

ChartPanel::ChartPanel(wxWindow *parent, Chart chart, const Look &look)
    : wxPanel(parent, wxID_ANY, wxDefaultPosition, wxDefaultSize, wxBORDER_NONE), chart(std::move(chart)), look(look) {
    SetBackgroundStyle(wxBG_STYLE_PAINT);
    hidden.resize(seriesNames(this->chart).size());
    view = measure(this->chart, hidden);
    Bind(wxEVT_PAINT, &ChartPanel::onPaint, this);
    Bind(wxEVT_MOTION, &ChartPanel::onMove, this);
    Bind(wxEVT_LEAVE_WINDOW, &ChartPanel::onMove, this);
    Bind(wxEVT_LEFT_DOWN, &ChartPanel::onClick, this);
    Bind(wxEVT_CONTEXT_MENU, &ChartPanel::onMenu, this);
    Bind(wxEVT_SIZE, [this](wxSizeEvent &event) {
        Refresh();
        event.Skip();
    });
}

wxColour ChartPanel::seriesColor(int index) const {
    const wxColour color = seriesColors[index % 8];
    return look.dark ? color : between(color, *wxBLACK, 0.22);
}

void ChartPanel::onPaint(wxPaintEvent &) {
    wxAutoBufferedPaintDC dc(this);
    dc.SetBackground(look.background);
    dc.Clear();
    const std::unique_ptr<wxGraphicsContext> to(wxGraphicsContext::Create(dc));
    if (!to) return;
    const double scale = FromDIP(100) / 100.0;
    to->Scale(scale, scale);
    const wxSize size = GetClientSize();
    draw(*to, size.x / scale, size.y / scale, true);
}

void ChartPanel::onMove(wxMouseEvent &event) {
    const wxPoint before = pointer;
    pointer = event.Leaving() ? wxPoint(-1, -1) : wxPoint(ToDIP(event.GetX()), ToDIP(event.GetY()));
    bool name = false;
    for (const wxRect &rect : names) name = name || rect.Contains(pointer);
    SetCursor(name && names.size() > 1 ? wxCursor(wxCURSOR_HAND) : wxNullCursor);
    if (pointer != before) Refresh();
    event.Skip();
}

void ChartPanel::onClick(wxMouseEvent &event) {
    const wxPoint at(ToDIP(event.GetX()), ToDIP(event.GetY()));
    for (std::size_t i = 0; i < names.size() && i < hidden.size() && names.size() > 1; ++i)
        if (names[i].Contains(at)) {
            hidden[i] = !hidden[i];
            view = measure(chart, hidden);
            Refresh();
        }
    event.Skip();
}

void ChartPanel::onMenu(wxContextMenuEvent &) {
    wxMenu menu;
    const int id = menu.Append(wxID_ANY, _("Save chart as picture..."))->GetId();
    if (GetPopupMenuSelectionFromUser(menu) == id) save();
}

wxBitmap ChartPanel::picture(double scale) {
    const wxSize size = ToDIP(GetClientSize());
    wxBitmap bitmap(int(size.x * scale), int(size.y * scale), 24);
    wxMemoryDC dc(bitmap);
    dc.SetBackground(look.background);
    dc.Clear();
    const std::unique_ptr<wxGraphicsContext> to(wxGraphicsContext::Create(dc));
    to->Scale(scale, scale);
    draw(*to, size.x, size.y, false);
    return bitmap;
}

void ChartPanel::save() {
    wxFileDialog dialog(this, _("Save chart"), "", "chart.png", _("PNG pictures (*.png)|*.png"),
                        wxFD_SAVE | wxFD_OVERWRITE_PROMPT);
    if (dialog.ShowModal() != wxID_OK) return;
    if (!picture(2).SaveFile(dialog.GetPath(), wxBITMAP_TYPE_PNG))
        wxMessageBox(_("The picture could not be saved. Is there another place for it?"), _("Save chart"),
                     wxICON_ERROR);
}

void ChartPanel::draw(wxGraphicsContext &to, double width, double height, bool inspect) {
    drawLegend(to, width);
    to.PushState();
    to.Translate(0, legendHeight);
    height -= legendHeight;
    const ChartFrame at = frameOf(chart, view, width, height);
    Reading reading;
    const bool reads = inspect && pointer.x >= 0 && pointer.y >= legendHeight &&
                       readAt(chart, view, width, height, pointer.x, pointer.y - legendHeight, reading);
    if (width > 90 && height > 60 && (chart.kind == Chart::Kind::heatmap || !view.active.empty())) {
        drawAxes(to, at, width, height);
        if (chart.kind == Chart::Kind::heatmap) drawHeatmap(to, at, reads ? reading.slot : -1);
        else if (chart.kind == Chart::Kind::lines) {
            if (reads) {
                to.SetPen(wxPen(look.faint, 1, wxPENSTYLE_SHORT_DASH));
                line(to, pointer.x, at.top, pointer.x, at.bottom);
            }
            for (int i : view.active) {
                const auto &points = chart.lines[std::size_t(i)].points;
                wxGraphicsPath path = to.CreatePath();
                path.MoveToPoint(at.toX(points[0].x), at.toY(points[0].y));
                for (const Point &point : points) path.AddLineToPoint(at.toX(point.x), at.toY(point.y));
                to.SetPen(to.CreatePen(
                    wxGraphicsPenInfo(seriesColor(i)).Width(2).Join(wxJOIN_ROUND).Cap(wxCAP_ROUND)));
                to.StrokePath(path);
                const auto mark = std::find_if(reading.marks.begin(), reading.marks.end(),
                                               [&](const Reading::Mark &one) { return one.series == i; });
                const bool single = points.size() == 1;
                if (!single && mark == reading.marks.end()) continue;
                const double x = single ? points[0].x : mark->x, y = single ? points[0].y : mark->y;
                to.SetBrush(wxBrush(seriesColor(i)));
                to.SetPen(wxPen(look.background, 1));
                to.DrawEllipse(at.toX(x) - 4, at.toY(y) - 4, 8, 8);
            }
        } else {
            const bool bars = chart.kind == Chart::Kind::bars;
            const std::size_t slots = bars ? chart.labels.size() : view.bins.size();
            for (std::size_t slot = 0; slot < slots; ++slot) {
                const double from = at.toX(bars ? double(slot) : view.bins[slot].from);
                const double end = at.toX(bars ? double(slot + 1) : view.bins[slot].to);
                if (reads && reading.slot == int(slot)) {
                    to.SetPen(*wxTRANSPARENT_PEN);
                    to.SetBrush(wxBrush(between(look.background, look.text, 0.08)));
                    to.DrawRectangle(from, at.top, end - from, at.bottom - at.top);
                }
                std::vector<double> heights;
                for (std::size_t i = 0; i < view.active.size(); ++i) {
                    if (!bars) heights.push_back(view.bins[slot].counts[i]);
                    else {
                        const auto &values = chart.series[std::size_t(view.active[i])].values;
                        heights.push_back(slot < values.size() && values[slot] ? *values[slot] : 0);
                    }
                }
                // Labels are separate things, bins touch each other.
                const double margin = bars ? (end - from) * 0.14 : 0;
                drawColumns(to, at, from + margin, end - margin, heights);
            }
        }
    }
    to.PopState();
    if (!reads) return;
    // The numbers under the pointer, at the right of the names.
    wxString text = fromUtf8(reading.title);
    for (const auto &row : reading.rows) text += "    " + fromUtf8(row.first) + ": " + fromUtf8(row.second);
    to.SetFont(GetFont(), look.text);
    const double from = names.empty() ? 12 : names.back().GetRight() + 24;
    write(to, text, width - 22, legendHeight / 2 + 2, Align::right, width - 22 - from);
}

void ChartPanel::drawLegend(wxGraphicsContext &to, double) {
    names.clear();
    double x = 44;
    const double middle = legendHeight / 2 + 2;
    std::vector<std::string> all = seriesNames(chart);
    const bool heat = chart.kind == Chart::Kind::heatmap;
    if (heat) all.push_back(chart.name);
    for (std::size_t i = 0; i < all.size(); ++i) {
        const bool off = i < hidden.size() && hidden[i];
        const wxString name = fromUtf8(all[i]);
        to.SetFont(GetFont(), off ? look.faint : look.text);
        double width, height;
        to.GetTextExtent(name, &width, &height);
        const double start = x;
        if (!heat) {
            to.SetPen(wxPen(seriesColor(int(i)), 1));
            to.SetBrush(off ? *wxTRANSPARENT_BRUSH : wxBrush(seriesColor(int(i))));
            to.DrawRectangle(x, middle - 5, 10, 10);
            x += 15;
        }
        to.DrawText(name, x, middle - height / 2);
        x += width;
        names.push_back(wxRect(int(start) - 3, 0, int(x - start) + 6, int(legendHeight)));
        x += 16;
    }
}

void ChartPanel::drawAxes(wxGraphicsContext &to, const ChartFrame &at, double width, double height) {
    const wxFont normal = GetFont(), small = normal.Scaled(0.9f);
    const double middle = (at.left + at.right) / 2, room = at.right - at.left;
    if (chart.title) {
        to.SetFont(normal.Bold(), look.text);
        write(to, fromUtf8(*chart.title), middle, 14, Align::center, room);
    }
    to.SetFont(small, look.text);
    if (chart.x) write(to, fromUtf8(*chart.x), middle, height - 9, Align::center, room);
    if (chart.y) {
        const wxString text = fitted(to, fromUtf8(*chart.y), at.bottom - at.top);
        double long_, high;
        to.GetTextExtent(text, &long_, &high);
        to.DrawText(text, 10 - high / 2, (at.top + at.bottom + long_) / 2, M_PI / 2);
    }
    to.SetFont(small, look.faint);
    const wxPen grid(between(look.background, look.text, 0.12), 1), zero(between(look.background, look.text, 0.4), 1);
    const bool heat = chart.kind == Chart::Kind::heatmap;
    const double under = at.bottom + 13;
    if (chart.kind == Chart::Kind::bars) {
        const double each = room / double(chart.labels.size());
        // Leave labels out rather than squeezing them until nobody can read them.
        const std::size_t step = std::size_t(std::max(1.0, std::ceil(26 / each)));
        for (std::size_t i = 0; i < chart.labels.size(); i += step)
            write(to, fromUtf8(chart.labels[i]), at.toX(double(i) + 0.5), under, Align::center,
                  std::max(12.0, each * double(step) - 6));
    } else
        for (double n : ticks(view.x, std::max(2.0, std::min(10.0, std::floor(width / 82))))) {
            if (heat && (n != std::floor(n) || n >= view.x.to)) continue;
            const double x = std::round(at.toX(heat ? n + 0.5 : n)) + 0.5;
            if (!heat) {
                to.SetPen(grid);
                line(to, x, at.top, x, at.bottom);
            }
            write(to, pretty(n), x, under, Align::center, 60);
        }
    for (double n : ticks(view.y, std::max(4.0, std::floor(height / 42)))) {
        if ((heat || chart.kind == Chart::Kind::histogram) && n != std::floor(n)) continue;
        if (heat && n >= view.y.to) continue;
        const double y = std::round(at.toY(heat ? n + 0.5 : n)) + 0.5;
        if (!heat) {
            to.SetPen(n == 0 ? zero : grid);
            line(to, at.left, y, at.right, y);
        }
        write(to, pretty(n), at.left - 8, y, Align::right, 40);
    }
}

void ChartPanel::drawColumns(wxGraphicsContext &to, const ChartFrame &at, double from, double end,
                             const std::vector<double> &heights) {
    const double width = (end - from) / double(heights.size());
    const double gap = width > 6 ? 2 : width > 3 ? 1 : 0, zero = at.toY(0);
    to.SetPen(*wxTRANSPARENT_PEN);
    for (std::size_t i = 0; i < heights.size(); ++i) {
        if (heights[i] == 0) continue;
        const double top = at.toY(heights[i]);
        to.SetBrush(wxBrush(seriesColor(view.active[i])));
        to.DrawRectangle(from + double(i) * width + gap / 2, std::min(top, zero), std::max(0.5, width - gap),
                         std::fabs(top - zero));
    }
}

void ChartPanel::drawHeatmap(wxGraphicsContext &to, const ChartFrame &at, int slot) {
    std::vector<double> known;
    for (const auto &value : chart.values)
        if (value) known.push_back(*value);
    Range range = rangeOf(known);
    const wxColour weak = between(look.background, look.text, look.dark ? 0.08 : 0.05);
    const wxColour strong = look.dark ? wxColour(0x0a, 0xe2, 0xa2) : wxColour(0x00, 0x83, 0x5d);
    const wxColour negative(0xfd, 0x88, 0x6d);
    // Negative values get a second color, with the background at zero.
    const bool both = range.from < 0 && range.to > 0;
    const double limit = std::max(-range.from, range.to);
    const Range all = range;
    if (both) range = {-limit, limit};
    const auto color = [&](double n) {
        if (both) return between(weak, n < 0 ? negative : strong, std::min(1.0, std::fabs(n) / limit));
        const double part = (n / 2 - all.from / 2) / (all.to / 2 - all.from / 2);
        return between(weak, strong, std::max(0.0, std::min(1.0, part)));
    };
    const std::size_t columns = std::size_t(chart.columns), rows = chart.values.size() / columns;
    const double width = (at.right - at.left) / double(columns), height = (at.bottom - at.top) / double(rows);
    to.SetPen(*wxTRANSPARENT_PEN);
    if (width < 3 || height < 3) {
        // Many cells are one picture, which is a lot quicker.
        wxImage image{int(columns), int(rows)};
        for (std::size_t i = 0; i < chart.values.size(); ++i) {
            const wxColour now = chart.values[i] ? color(*chart.values[i]) : look.background;
            image.SetRGB(int(i % columns), int(i / columns), now.Red(), now.Green(), now.Blue());
        }
        const int w = std::max(1, int(at.right - at.left)), h = std::max(1, int(at.bottom - at.top));
        to.DrawBitmap(wxBitmap(image.Scale(w, h)), at.left, at.top, w, h);
    } else {
        const double gap = std::min(width, height) > 12 ? 1 : 0;
        for (std::size_t i = 0; i < chart.values.size(); ++i) {
            if (!chart.values[i]) continue;
            to.SetBrush(wxBrush(color(*chart.values[i])));
            // Small cells overlap slightly, or thin lines would show between them.
            to.DrawRectangle(at.left + double(i % columns) * width, at.top + double(i / columns) * height,
                             width - gap + (gap > 0 ? 0 : 0.6), height - gap + (gap > 0 ? 0 : 0.6));
        }
    }
    if (slot >= 0) {
        to.SetBrush(*wxTRANSPARENT_BRUSH);
        to.SetPen(wxPen(look.text, 1));
        to.DrawRectangle(at.left + double(std::size_t(slot) % columns) * width,
                         at.top + double(std::size_t(slot) / columns) * height, width, height);
        to.SetPen(*wxTRANSPARENT_PEN);
    }
    const int steps = 48;
    for (int i = 0; i < steps; ++i) {
        const double part = (i + 0.5) / steps;
        to.SetBrush(wxBrush(color(range.from * (1 - part) + range.to * part)));
        const double each = (at.bottom - at.top) / steps;
        to.DrawRectangle(at.right + 12, at.bottom - (i + 1) * each, 8, each + 0.6);
    }
    to.SetFont(GetFont().Scaled(0.9f), look.faint);
    write(to, pretty(range.to, 3), at.right + 25, at.top + 5, Align::left, 40);
    write(to, pretty(range.from, 3), at.right + 25, at.bottom - 5, Align::left, 40);
}

} // namespace clover
