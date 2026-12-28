#include "chart.h"
#include "json.h"
#include <algorithm>
#include <cfloat>
#include <cmath>
#include <cstdlib>

namespace clover {

Range rangeOf(const std::vector<double> &values) {
    double from = INFINITY, to = -INFINITY;
    for (double value : values) {
        from = std::min(from, value);
        to = std::max(to, value);
    }
    if (from > to) return {0, 1};
    return from == to ? Range{from - 1, to + 1} : Range{from, to};
}

std::vector<double> ticks(Range range, double count) {
    // Halves, because the whole range can be more than a number holds.
    const double raw = ((range.to / 2 - range.from / 2) / count) * 2;
    const double unit = std::pow(10, std::floor(std::log10(raw)));
    double step = 10 * unit;
    for (double n : {1.0, 2.0, 2.5, 5.0, 10.0})
        if (n * unit >= raw) {
            step = n * unit;
            break;
        }
    std::vector<double> values;
    for (int i = 0; i < 60; i++) {
        const double n = (std::ceil(range.from / step - 0.002) + i) * step;
        if (!(n - range.to <= step * 0.002)) break;
        values.push_back(n);
    }
    return values;
}

std::string pretty(double number, int digits) {
    const double rounded = shortened(number, digits);
    if (std::fabs(rounded) < 1e7) return numberText(rounded);
    // The shortest digits with an exponent, as in 1.5e+12.
    char text[64];
    for (int more = 0; more < digits; more++) {
        std::snprintf(text, sizeof text, "%.*e", more, rounded);
        if (std::strtod(text, nullptr) == rounded) break;
    }
    std::string found = text;
    // Other languages have a comma there.
    std::replace(found.begin(), found.end(), ',', '.');
    const std::size_t power = found.find('e') + 2;
    while (power < found.size() - 1 && found[power] == '0') found.erase(power, 1);
    return found;
}

namespace {

std::vector<Bin> histogram(const std::vector<const Values *> &series, std::optional<int> count) {
    std::vector<double> values;
    std::size_t longest = 0;
    for (const Values *one : series) {
        longest = std::max(longest, one->values.size());
        for (const auto &value : one->values)
            if (value) values.push_back(*value);
    }
    if (values.empty()) return {};
    const Range range = rangeOf(values);
    std::vector<double> edges;
    if (!count) {
        edges = ticks(range, std::min(40.0, std::max(5.0, std::sqrt(double(longest)))));
        // Numbers that hardly differ have no round limits between them.
        if (edges.size() < 2 || edges[0] == edges[1]) count = 10;
    }
    if (count) {
        edges.clear();
        for (int i = 0; i <= *count; i++)
            edges.push_back(range.from * (1 - double(i) / *count) + range.to * (double(i) / *count));
    } else {
        const double step = edges[1] - edges[0];
        if (edges.front() > range.from) edges.insert(edges.begin(), std::max(-DBL_MAX, edges.front() - step));
        if (edges.back() < range.to) edges.push_back(std::min(DBL_MAX, edges.back() + step));
    }
    std::vector<Bin> bins;
    for (std::size_t i = 0; i + 1 < edges.size(); i++)
        bins.push_back({edges[i], edges[i + 1], std::vector<int>(series.size())});
    const double half = edges.back() / 2 - edges.front() / 2;
    for (std::size_t i = 0; i < series.size(); i++)
        for (const auto &value : series[i]->values) {
            if (!value) continue;
            const double share = (*value / 2 - edges.front() / 2) / half;
            const double bin = std::floor(share * double(bins.size()));
            bins[std::size_t(std::max(0.0, std::min(bin, double(bins.size()) - 1)))].counts[i]++;
        }
    return bins;
}

// Keeps the longest bar away from the edge of the chart.
constexpr double headroom = 1.06;

double shareOf(double n, Range range) {
    return (n / 2 - range.from / 2) / (range.to / 2 - range.from / 2);
}
double valueAt(double part, Range range) { return range.from * (1 - part) + range.to * part; }

std::string shown(const std::optional<double> &value) { return value ? pretty(*value) : "no value"; }

} // namespace

std::vector<std::string> seriesNames(const Chart &chart) {
    std::vector<std::string> names;
    if (chart.kind == Chart::Kind::lines)
        for (const Series &one : chart.lines) names.push_back(one.name);
    else if (chart.kind != Chart::Kind::heatmap)
        for (const Values &one : chart.series) names.push_back(one.name);
    return names;
}

ChartView measure(const Chart &chart, const std::vector<bool> &hidden) {
    ChartView view;
    if (chart.kind == Chart::Kind::heatmap) {
        view.x = {0, double(chart.columns)};
        view.y = {0, double(chart.values.size()) / chart.columns};
        return view;
    }
    const std::size_t count = chart.kind == Chart::Kind::lines ? chart.lines.size() : chart.series.size();
    for (std::size_t i = 0; i < count; i++)
        if (i >= hidden.size() || !hidden[i]) view.active.push_back(int(i));
    if (chart.kind == Chart::Kind::lines) {
        std::vector<double> xs, ys;
        std::vector<int> filled;
        for (int i : view.active) {
            for (const Point &point : chart.lines[i].points) {
                xs.push_back(point.x);
                ys.push_back(point.y);
            }
            if (!chart.lines[i].points.empty()) filled.push_back(i);
        }
        view.active = filled;
        view.x = rangeOf(xs);
        view.y = rangeOf(ys);
        return view;
    }
    if (chart.kind == Chart::Kind::bars) {
        // Bars compare lengths, so they always start at zero.
        std::vector<double> heights{0};
        for (int i : view.active)
            for (const auto &value : chart.series[i].values)
                if (value) heights.push_back(*value);
        view.y = rangeOf(heights);
        if (std::all_of(heights.begin(), heights.end(), [](double n) { return n == 0; })) view.y.from = 0;
        view.y.from *= headroom;
        view.y.to *= headroom;
        view.x = {0, double(chart.labels.size())};
        return view;
    }
    std::vector<const Values *> on;
    for (int i : view.active) on.push_back(&chart.series[i]);
    view.bins = histogram(on, chart.bins);
    if (!view.bins.empty()) view.x = {view.bins.front().from, view.bins.back().to};
    int most = 1;
    for (const Bin &bin : view.bins)
        for (int number : bin.counts) most = std::max(most, number);
    view.y = {0, most * headroom};
    return view;
}

double ChartFrame::toX(double n) const { return left + shareOf(n, x) * (right - left); }
double ChartFrame::toY(double n) const { return top + shareOf(n, down) * (bottom - top); }
double ChartFrame::fromX(double n) const { return valueAt((n - left) / (right - left), x); }
double ChartFrame::fromY(double n) const { return valueAt((n - top) / (bottom - top), down); }

ChartFrame frameOf(const Chart &chart, const ChartView &view, double width, double height) {
    const bool heat = chart.kind == Chart::Kind::heatmap;
    // The first row of a heatmap is at the top, like a table.
    return {44.0 + (chart.y ? 20 : 0),
            width - (heat ? 66 : 22),
            14.0 + (chart.title ? 22 : 0),
            height - 29 - (chart.x ? 18 : 0),
            view.x,
            heat ? view.y : Range{view.y.to, view.y.from}};
}

bool readAt(const Chart &chart, const ChartView &view, double width, double height, double x, double y,
            Reading &reading) {
    const ChartFrame at = frameOf(chart, view, width, height);
    if (x < at.left || x > at.right || y < 0 || y > height) return false;
    reading = {};
    const double value = at.fromX(x);
    if (chart.kind == Chart::Kind::heatmap) {
        const int rows = int(chart.values.size()) / chart.columns;
        const int column = std::min(chart.columns - 1, int(value));
        const int row = std::max(0, std::min(rows - 1, int(std::floor(at.fromY(y)))));
        reading.slot = row * chart.columns + column;
        reading.title = "row " + std::to_string(row) + ", column " + std::to_string(column);
        reading.rows.push_back({chart.name, shown(chart.values[reading.slot])});
        return true;
    }
    if (view.active.empty()) return false;
    if (chart.kind == Chart::Kind::lines) {
        for (int i : view.active) {
            const auto &points = chart.lines[i].points;
            Point near = points.front();
            // The last one of those that are equally near
            for (const Point &point : points)
                if (std::fabs(point.x - value) <= std::fabs(near.x - value)) near = point;
            reading.marks.push_back({i, near.x, near.y});
            reading.rows.push_back({chart.lines[i].name, pretty(near.y)});
        }
        reading.title = "x = " + pretty(reading.marks[0].x);
        return true;
    }
    if (chart.kind == Chart::Kind::bars) {
        reading.slot = std::min(int(chart.labels.size()) - 1, int(value));
        if (reading.slot < 0) return false;
        reading.title = chart.labels[reading.slot];
        for (int i : view.active) {
            const auto &values = chart.series[i].values;
            reading.rows.push_back({chart.series[i].name,
                                    std::size_t(reading.slot) < values.size() ? shown(values[reading.slot])
                                                                              : "no value"});
        }
        return true;
    }
    if (view.bins.empty()) return false;
    const Bin &first = view.bins[0];
    reading.slot = std::max(
        0, std::min(int(view.bins.size()) - 1, int(std::floor((value - first.from) / (first.to - first.from)))));
    const Bin &bin = view.bins[reading.slot];
    reading.title = pretty(bin.from) + " to " + pretty(bin.to);
    for (std::size_t i = 0; i < view.active.size(); i++)
        reading.rows.push_back({chart.series[view.active[i]].name, std::to_string(bin.counts[i])});
    return true;
}

} // namespace clover
