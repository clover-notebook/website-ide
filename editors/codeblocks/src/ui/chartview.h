// One chart below a cell.
#pragma once
#include "../core/chart.h"
#include "look.h"
#include <wx/panel.h>

class wxGraphicsContext;

namespace clover {

class ChartPanel : public wxPanel {
public:
    ChartPanel(wxWindow *parent, Chart chart, const Look &look);
    /** The height that it wants. */
    static int heightFor(const wxWindow *window) { return window->FromDIP(236); }

private:
    void onPaint(wxPaintEvent &);
    void onMove(wxMouseEvent &event);
    void onClick(wxMouseEvent &event);
    void onMenu(wxContextMenuEvent &);
    void draw(wxGraphicsContext &to, double width, double height, bool inspect);
    void drawLegend(wxGraphicsContext &to, double width);
    void drawAxes(wxGraphicsContext &to, const ChartFrame &at, double width, double height);
    void drawColumns(wxGraphicsContext &to, const ChartFrame &at, double from, double end,
                     const std::vector<double> &heights);
    void drawHeatmap(wxGraphicsContext &to, const ChartFrame &at, int slot);
    wxColour seriesColor(int index) const;
    wxBitmap picture(double scale);
    void save();

    const Chart chart;
    const Look look;
    std::vector<bool> hidden;
    ChartView view;
    wxPoint pointer{-1, -1};
    // Where the names of the series are, to click on them.
    std::vector<wxRect> names;
};

} // namespace clover
