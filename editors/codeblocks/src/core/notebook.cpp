#include "notebook.h"
#include "json.h"
#include <cmath>
#include <stdexcept>

namespace clover {
namespace {

using Kind = Json::Kind;

constexpr std::size_t mostCharts = 16, mostSeries = 16, mostPoints = 20000, mostLabels = 200, mostValues = 65536;
constexpr int mostBins = 200;
constexpr std::size_t longestName = 512;
constexpr std::size_t mostPictures = 24, savedPictures = 2 * 1024 * 1024;
constexpr int largestSide = 4096;

[[noreturn]] void fail(const char *message) { throw std::runtime_error(message); }
[[noreturn]] void badChart() { fail("Invalid chart data."); }

const Json &member(const Json &object, const char *name) {
    static const Json none;
    const Json *found = object.find(name);
    return found ? *found : none;
}
bool isName(const Json &value) { return value.is(Kind::text) && value.text().size() <= longestName * 4; }
bool isNumber(const Json &value) { return value.is(Kind::number) && std::isfinite(value.number()); }
bool isWhole(const Json &value, double from, double to) {
    return isNumber(value) && value.number() == std::floor(value.number()) && value.number() >= from &&
           value.number() <= to;
}

std::vector<Series> readSeries(const Json &value) {
    if (!value.is(Kind::list) || value.items().size() > mostSeries) fail("Invalid cell output.");
    std::vector<Series> result;
    for (const Json &item : value.items()) {
        const Json &points = member(item, "points");
        if (!isName(member(item, "name")) || !points.is(Kind::list) || points.items().size() > mostPoints)
            fail("Invalid plot data.");
        Series series{member(item, "name").text(), {}};
        for (const Json &point : points.items()) {
            if (point.items().size() != 2 || !isNumber(point.items()[0]) || !isNumber(point.items()[1]))
                fail("Invalid plot data.");
            series.points.push_back({point.items()[0].number(), point.items()[1].number()});
        }
        result.push_back(std::move(series));
    }
    return result;
}

std::vector<std::optional<double>> readValues(const Json &list, std::size_t limit, bool gaps) {
    if (!list.is(Kind::list) || list.items().size() > limit) badChart();
    std::vector<std::optional<double>> result;
    for (const Json &value : list.items()) {
        if (isNumber(value)) result.emplace_back(value.number());
        else if (gaps && value.is(Kind::null)) result.emplace_back();
        else badChart();
    }
    return result;
}

Chart readChart(const Json &value) {
    Chart chart;
    for (const auto &[name, to] : {std::pair("title", &chart.title), {"x", &chart.x}, {"y", &chart.y}}) {
        const Json *text = value.find(name);
        if (!text) continue;
        if (!isName(*text)) badChart();
        *to = text->text();
    }
    const auto named = [&](std::size_t limit, bool gaps) {
        const Json &series = member(value, "series");
        if (!series.is(Kind::list) || series.items().size() > mostSeries) badChart();
        for (const Json &item : series.items()) {
            if (!isName(member(item, "name"))) badChart();
            chart.series.push_back({member(item, "name").text(), readValues(member(item, "values"), limit, gaps)});
        }
    };
    const std::string &kind = member(value, "kind").text();
    if (kind == "lines") {
        chart.kind = Chart::Kind::lines;
        chart.lines = readSeries(member(value, "series"));
    } else if (kind == "bars") {
        chart.kind = Chart::Kind::bars;
        const Json &labels = member(value, "labels");
        if (!labels.is(Kind::list) || labels.items().size() > mostLabels) badChart();
        for (const Json &label : labels.items()) {
            if (!isName(label)) badChart();
            chart.labels.push_back(label.text());
        }
        named(mostLabels, true);
        for (const Values &series : chart.series)
            if (series.values.size() != chart.labels.size()) badChart();
    } else if (kind == "histogram") {
        chart.kind = Chart::Kind::histogram;
        if (const Json *bins = value.find("bins")) {
            if (!isWhole(*bins, 1, mostBins)) badChart();
            chart.bins = static_cast<int>(bins->number());
        }
        named(mostPoints, false);
    } else if (kind == "heatmap") {
        chart.kind = Chart::Kind::heatmap;
        const Json &columns = member(value, "columns");
        if (!isName(member(value, "name")) || !isWhole(columns, 1, double(mostValues))) badChart();
        chart.name = member(value, "name").text();
        chart.columns = static_cast<int>(columns.number());
        chart.values = readValues(member(value, "values"), mostValues, true);
        if (chart.values.empty() || chart.values.size() % std::size_t(chart.columns)) badChart();
    } else {
        badChart();
    }
    return chart;
}

Output readOutput(const Json &value) {
    if (!value.is(Kind::object) || !member(value, "text").is(Kind::text)) fail("Invalid cell output.");
    Output output;
    output.text = member(value, "text").text();
    output.series = readSeries(member(value, "series"));
    if (const Json *charts = value.find("charts")) {
        if (!charts->is(Kind::list) || charts->items().size() > mostCharts) badChart();
        for (const Json &chart : charts->items()) output.charts.push_back(readChart(chart));
    }
    if (const Json *pictures = value.find("pictures")) {
        if (!pictures->is(Kind::list) || pictures->items().size() > mostPictures) fail("Invalid picture data.");
        for (const Json &item : pictures->items()) {
            const Json &title = member(item, "title"), &width = member(item, "width"),
                       &height = member(item, "height"), &png = member(item, "png");
            if (!isName(title) || !isWhole(width, 1, largestSide) || !isWhole(height, 1, largestSide) ||
                !png.is(Kind::text) || png.text().compare(0, 11, "iVBORw0KGgo"))
                fail("Invalid picture data.");
            output.pictures.push_back({title.text(), int(width.number()), int(height.number()), png.text()});
        }
    }
    output.stale = member(value, "stale").truth();
    output.error = member(value, "error").truth();
    return output;
}

Json seriesJson(const std::vector<Series> &all) {
    Json result = Json::list();
    for (const Series &series : all) {
        Json points = Json::list();
        for (const Point &point : series.points) {
            Json pair = Json::list();
            pair.add(point.x);
            pair.add(point.y);
            points.add(std::move(pair));
        }
        Json item = Json::object();
        item.set("name", series.name);
        item.set("points", std::move(points));
        result.add(std::move(item));
    }
    return result;
}

Json valuesJson(const std::vector<std::optional<double>> &values) {
    Json result = Json::list();
    for (const auto &value : values) result.add(value ? Json(*value) : Json());
    return result;
}

Json chartJson(const Chart &chart) {
    Json result = Json::object();
    if (chart.title) result.set("title", *chart.title);
    if (chart.x) result.set("x", *chart.x);
    if (chart.y) result.set("y", *chart.y);
    const auto series = [&] {
        Json list = Json::list();
        for (const Values &item : chart.series) {
            Json one = Json::object();
            one.set("name", item.name);
            one.set("values", valuesJson(item.values));
            list.add(std::move(one));
        }
        result.set("series", std::move(list));
    };
    switch (chart.kind) {
    case Chart::Kind::lines:
        result.set("kind", "lines");
        result.set("series", seriesJson(chart.lines));
        break;
    case Chart::Kind::bars: {
        result.set("kind", "bars");
        Json labels = Json::list();
        for (const std::string &label : chart.labels) labels.add(label);
        result.set("labels", std::move(labels));
        series();
        break;
    }
    case Chart::Kind::histogram:
        result.set("kind", "histogram");
        if (chart.bins) result.set("bins", *chart.bins);
        series();
        break;
    case Chart::Kind::heatmap:
        result.set("kind", "heatmap");
        result.set("name", chart.name);
        result.set("columns", chart.columns);
        result.set("values", valuesJson(chart.values));
        break;
    }
    return result;
}

const char *kindName(CellKind kind) {
    switch (kind) {
    case CellKind::declarations: return "declarations";
    case CellKind::markdown: return "markdown";
    default: return "code";
    }
}

/** Pictures are left out where `space` is used up. Without it, all are. */
std::string write(const Notebook &notebook, std::size_t *space) {
    Json file = Json::object();
    file.set("format", "clover-c-notebook");
    file.set("version", 1);
    if (notebook.mode == Mode::topToBottom) file.set("executionMode", "top-to-bottom");
    if (notebook.namesLanguage && notebook.language == Language::cpp) file.set("language", "c++");
    Json cells = Json::list();
    for (const Cell &cell : notebook.cells) {
        Json item = Json::object();
        item.set("kind", kindName(cell.kind));
        item.set("source", cell.source);
        if (cell.output) {
            const Output &from = *cell.output;
            Json output = Json::object();
            output.set("text", from.text);
            output.set("series", seriesJson(from.series));
            if (!from.charts.empty()) {
                Json charts = Json::list();
                for (const Chart &chart : from.charts) charts.add(chartJson(chart));
                output.set("charts", std::move(charts));
            }
            if (space && !from.pictures.empty()) {
                Json pictures = Json::list();
                for (const Picture &picture : from.pictures) {
                    // The title, the size and the punctuation take far less.
                    const std::size_t size = picture.png.size() + 4096;
                    if (size > *space) continue;
                    *space -= size;
                    Json one = Json::object();
                    one.set("title", picture.title);
                    one.set("width", picture.width);
                    one.set("height", picture.height);
                    one.set("png", picture.png);
                    pictures.add(std::move(one));
                }
                output.set("pictures", std::move(pictures));
            }
            if (from.stale) output.set("stale", true);
            if (from.error) output.set("error", true);
            item.set("output", std::move(output));
        }
        cells.add(std::move(item));
    }
    file.set("cells", std::move(cells));
    return file.write() + "\n";
}

} // namespace

int newId() {
    static int last = 0;
    return ++last;
}

Notebook readNotebook(const std::string &file, Language byName) {
    const bool mark = file.compare(0, 3, "\xEF\xBB\xBF") == 0;
    const Json data = Json::parse(mark ? file.substr(3) : file);
    const Json &cells = member(data, "cells"), &version = member(data, "version");
    if (member(data, "format").text() != "clover-c-notebook" || !version.is(Kind::number) ||
        version.number() != 1 || !cells.is(Kind::list) || cells.items().size() > mostCells)
        fail("Expected a Clover Notebook file (version 1, up to 200 cells).");
    Notebook notebook;
    notebook.language = byName;
    if (const Json *mode = data.find("executionMode")) {
        if (mode->text() == "top-to-bottom") notebook.mode = Mode::topToBottom;
        else if (mode->text() != "free") fail("Unknown notebook execution mode.");
    }
    if (const Json *language = data.find("language")) {
        if (language->text() == "c++") {
            notebook.namesLanguage = byName == Language::c;
            notebook.language = Language::cpp;
        } else if (language->text() != "c") {
            fail("This notebook is in a language that Clover Notebook doesn't know.");
        }
    }
    for (const Json &item : cells.items()) {
        const std::string &kind = member(item, "kind").text();
        const Json &source = member(item, "source");
        if ((kind != "code" && kind != "declarations" && kind != "markdown") || !source.is(Kind::text))
            throw std::runtime_error("Invalid cell " + std::to_string(notebook.cells.size() + 1) + ".");
        Cell cell;
        cell.id = newId();
        cell.kind = kind == "code"           ? CellKind::code
                    : kind == "declarations" ? CellKind::declarations
                                             : CellKind::markdown;
        cell.source = source.text();
        if (const Json *output = item.find("output"))
            cell.output = std::make_shared<Output>(readOutput(*output));
        notebook.cells.push_back(std::move(cell));
    }
    if (notebook.cells.empty()) notebook.cells.push_back({newId(), CellKind::code, "", nullptr});
    return notebook;
}

std::string writeNotebook(const Notebook &notebook) {
    bool pictures = false;
    for (const Cell &cell : notebook.cells) pictures |= cell.output && !cell.output->pictures.empty();
    std::string plain = write(notebook, nullptr);
    if (!pictures) return plain;
    // Pictures get the room that the rest leaves, so that the file still opens.
    std::size_t space = plain.size() < largestFile ? largestFile - plain.size() : 0;
    if (space > savedPictures) space = savedPictures;
    return write(notebook, &space);
}

} // namespace clover
