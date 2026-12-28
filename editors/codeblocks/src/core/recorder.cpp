#include "recorder.h"
#include "json.h"
#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <stdexcept>

namespace clover {
namespace {

[[noreturn]] void fail(const char *message) { throw std::runtime_error(message); }

const std::string &valueAt(const Message &message, std::size_t index) {
    static const std::string none;
    return index < message.values.size() ? message.values[index] : none;
}
double number(const Message &message, std::size_t index) {
    // The program and this one can disagree about the decimal point.
    const std::string &text = valueAt(message, index);
    if (text.find("nan") != std::string::npos) return NAN;
    if (text.find("inf") != std::string::npos) return text[0] == '-' ? -INFINITY : INFINITY;
    std::string plain = text;
    std::replace(plain.begin(), plain.end(), ',', '.');
    try {
        return numberOf(plain);
    } catch (const std::exception &) {
        return NAN;
    }
}
std::string textOr(const Message &message, std::size_t index, const char *otherwise) {
    const auto text = textValue(valueAt(message, index));
    return text && !text->empty() ? *text : otherwise;
}
std::optional<std::string> title(const Message &message, std::size_t index) {
    auto text = textValue(valueAt(message, index));
    if (text && text->empty()) text.reset();
    return text;
}

template <class T> T &named(std::vector<T> &list, const std::string &name) {
    for (T &item : list)
        if (item.name == name) return item;
    if (list.size() >= 16) fail("A plot can contain up to 16 series.");
    list.push_back({name, {}});
    return list.back();
}

} // namespace

void ChartRecorder::count() {
    if (++points > 20000) fail("Plot limit reached (20,000 points per run).");
}
Chart &ChartRecorder::add(Chart chart) {
    if (charts.size() >= 16) fail("A cell or program can show up to 16 charts.");
    started.reset();
    open = true;
    charts.push_back(std::move(chart));
    return charts.back();
}
Chart &ChartRecorder::chart(Chart::Kind kind) {
    if (!started && open && charts.back().kind == kind) return charts.back();
    Chart made = started.value_or(Chart());
    made.kind = kind;
    if (kind == Chart::Kind::histogram) made.bins = bins;
    return add(std::move(made));
}

bool ChartRecorder::receive(const Message &message) {
    const std::string &name = message.name;
    if (name == "chart") {
        started = Chart();
        started->title = title(message, 0);
        started->x = title(message, 1);
        started->y = title(message, 2);
        open = false;
        bins.reset();
    } else if (name == "point") {
        const double x = number(message, 1), y = number(message, 2);
        if (!std::isfinite(x) || !std::isfinite(y)) return true;
        count();
        const bool inChart = started || (open && charts.back().kind == Chart::Kind::lines);
        auto &lines = inChart ? chart(Chart::Kind::lines).lines : series;
        named(lines, textOr(message, 0, "Series")).points.push_back({x, y});
    } else if (name == "bar") {
        const double value = number(message, 2);
        if (!std::isfinite(value)) return true;
        count();
        Chart &bars = chart(Chart::Kind::bars);
        Values &one = named(bars.series, textOr(message, 0, "Series"));
        one.values.resize(bars.labels.size());
        const std::string label = textOr(message, 1, "");
        auto found = std::find(bars.labels.begin(), bars.labels.end(), label);
        const std::size_t index = std::size_t(found - bars.labels.begin());
        if (found == bars.labels.end()) {
            if (bars.labels.size() >= 200) fail("A bar chart can contain up to 200 labels.");
            bars.labels.push_back(label);
            for (Values &each : bars.series) each.values.resize(bars.labels.size());
        }
        one.values[index] = value;
    } else if (name == "sample") {
        const double value = number(message, 1);
        if (!std::isfinite(value)) return true;
        count();
        named(chart(Chart::Kind::histogram).series, textOr(message, 0, "Series")).values.emplace_back(value);
    } else if (name == "bins") {
        const double wanted = number(message, 0);
        if (!(wanted >= 0 && wanted <= 200)) fail("Choose 1 to 200 histogram bins, or 0 for automatic.");
        bins.reset();
        if (wanted > 0) bins = int(wanted);
        if (open && charts.back().kind == Chart::Kind::histogram) charts.back().bins = bins;
    } else if (name == "heatmap") {
        const double rows = number(message, 1), columns = number(message, 2);
        if (!(rows >= 1 && columns >= 1 && rows * columns <= 65536))
            fail("plot_heatmap needs at least one row and column, and up to 65,536 values.");
        const std::size_t size = std::size_t(rows * columns);
        const std::string bytes = bytesValue(valueAt(message, 3));
        if (bytes.size() < size * sizeof(double)) fail("plot_heatmap needs a pointer to its double values.");
        if ((cells += size) > 65536) fail("Heatmap limit reached (65,536 values per run).");
        Chart made = started.value_or(Chart());
        made.kind = Chart::Kind::heatmap;
        made.name = textOr(message, 0, "Heatmap");
        made.columns = int(columns);
        for (std::size_t i = 0; i < size; ++i) {
            double value;
            std::memcpy(&value, bytes.data() + i * sizeof value, sizeof value);
            // Six digits are more than colors can show, and keep notebooks small.
            if (std::isfinite(value)) made.values.emplace_back(shortened(value, 6));
            else made.values.emplace_back();
        }
        add(std::move(made));
    } else {
        return false;
    }
    return true;
}

void ChartRecorder::take(Output &to) {
    to.series.insert(to.series.end(), series.begin(), series.end());
    to.charts.insert(to.charts.end(), charts.begin(), charts.end());
    series.clear();
    charts.clear();
    started.reset();
    bins.reset();
    open = false;
}

Pixels readPixels(const Message &message) {
    const double width = number(message, 1), height = number(message, 2), channels = number(message, 3);
    if (!(width >= 1 && height >= 1 && width <= 4096 && height <= 4096))
        fail("show_picture needs a size from 1 to 4096 pixels.");
    if (!(channels >= 1 && channels <= 4)) fail("show_picture needs 1, 2, 3 or 4 channels.");
    Pixels pixels{textOr(message, 0, ""), int(width), int(height), int(channels), bytesValue(valueAt(message, 4))};
    if (pixels.bytes.size() < std::size_t(width * height * channels))
        fail("show_picture does not point to enough data. Check the pointer and the sizes.");
    return pixels;
}

Sound readSound(const Message &message) {
    const double frames = number(message, 1), channels = number(message, 2), rate = number(message, 3);
    if (!(channels >= 1 && channels <= 2)) fail("play_sound needs 1 or 2 channels.");
    if (!(rate >= 3000 && rate <= 192000)) fail("play_sound needs a rate from 3,000 to 192,000.");
    if (!(frames >= 1)) fail("play_sound needs at least one frame.");
    const std::string bytes = bytesValue(valueAt(message, 4));
    const std::size_t samples = std::size_t(frames * channels);
    if (bytes.size() < samples * sizeof(float))
        fail("play_sound does not point to enough data. Check the pointer and the sizes.");
    Sound sound{textOr(message, 0, ""), "RIFF"};
    std::string &wav = sound.wav;
    const auto put = [&](unsigned long value, int size) {
        for (int i = 0; i < size; ++i) wav += char(value >> (8 * i) & 255);
    };
    const unsigned long data = static_cast<unsigned long>(samples * 2), step = static_cast<unsigned long>(channels) * 2;
    put(36 + data, 4);
    wav += "WAVEfmt ";
    put(16, 4);
    put(1, 2);
    put(static_cast<unsigned long>(channels), 2);
    put(static_cast<unsigned long>(rate), 4);
    put(static_cast<unsigned long>(rate) * step, 4);
    put(step, 2);
    put(16, 2);
    wav += "data";
    put(data, 4);
    for (std::size_t i = 0; i < samples; ++i) {
        float value;
        std::memcpy(&value, bytes.data() + i * sizeof value, sizeof value);
        const double inside = std::isfinite(value) ? std::max(-1.0, std::min(1.0, double(value))) : 0;
        put(static_cast<unsigned long>(std::lround(inside * 32767)) & 0xFFFF, 2);
    }
    return sound;
}

} // namespace clover
