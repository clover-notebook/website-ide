// Where everything of a chart goes, as in chart.js of clover-libraries, which
// draws the charts of Clover Notebook. The drawing itself is in ui/chartview.cpp.
#pragma once
#include "notebook.h"

namespace clover {

struct Range {
    double from, to;
};
struct Bin {
    double from, to;
    std::vector<int> counts;
};
/** The ranges of a chart, without the series that are hidden. */
struct ChartView {
    // Positions of the series on show, so that colors never move.
    std::vector<int> active;
    Range x{0, 1}, y{0, 1};
    std::vector<Bin> bins;
};

Range rangeOf(const std::vector<double> &values);
std::vector<double> ticks(Range range, double count);
/** A number with 4 digits, or as many as asked for. */
std::string pretty(double number, int digits = 4);
std::vector<std::string> seriesNames(const Chart &chart);
ChartView measure(const Chart &chart, const std::vector<bool> &hidden);

struct ChartFrame {
    double left, right, top, bottom;
    Range x, down;
    double toX(double n) const;
    double toY(double n) const;
    double fromX(double n) const;
    double fromY(double n) const;
};
ChartFrame frameOf(const Chart &chart, const ChartView &view, double width, double height);

/** What is under the pointer: a title and a value for each series. */
struct Reading {
    struct Mark {
        int series;
        double x, y;
    };
    std::string title;
    std::vector<std::pair<std::string, std::string>> rows;
    std::vector<Mark> marks;
    // The label, bin or cell of a heatmap, or -1.
    int slot = -1;
};
bool readAt(const Chart &chart, const ChartView &view, double width, double height, double x, double y,
            Reading &reading);

} // namespace clover
