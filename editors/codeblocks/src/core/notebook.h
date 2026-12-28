// A notebook and its file format, .ccnb and .cppcnb. docs/ccnb.md describes it.
#pragma once
#include <memory>
#include <optional>
#include <string>
#include <vector>

namespace clover {

enum class Language { c, cpp };
enum class CellKind { code, declarations, markdown };
enum class Mode { free, topToBottom };

struct Point {
    double x, y;
};
struct Series {
    std::string name;
    std::vector<Point> points;
};
/** The values of one name in a bar chart or a histogram. An empty one leaves a gap. */
struct Values {
    std::string name;
    std::vector<std::optional<double>> values;
};
struct Chart {
    enum class Kind { lines, bars, histogram, heatmap };
    Kind kind = Kind::lines;
    std::optional<std::string> title, x, y;
    std::vector<Series> lines;
    std::vector<std::string> labels;
    std::vector<Values> series;
    std::optional<int> bins;
    std::string name;
    int columns = 0;
    std::vector<std::optional<double>> values;
};
struct Picture {
    std::string title;
    int width = 0, height = 0;
    // A PNG file in base64
    std::string png;
};
/** Sounds are only there until the notebook is closed. */
struct Sound {
    std::string title;
    // A WAV file
    std::string wav;
};
struct Output {
    std::string text;
    std::vector<Series> series;
    std::vector<Chart> charts;
    std::vector<Picture> pictures;
    std::vector<Sound> sounds;
    bool stale = false;
    bool error = false;
    // Parts of the text from the error output, as start and end. Not saved.
    std::vector<std::pair<std::size_t, std::size_t>> errors;
    // What the user typed, and where in the text. Not saved.
    std::vector<std::pair<std::size_t, std::string>> typed;
    // Something that the editor says about the run. Not saved.
    std::string note;

    bool empty() const {
        return text.empty() && series.empty() && charts.empty() && pictures.empty() && sounds.empty() &&
               typed.empty() && note.empty();
    }
};
struct Cell {
    // Stays the same while the cell moves. Not saved.
    int id = 0;
    CellKind kind = CellKind::code;
    std::string source;
    // Shared, because going back in the history of a notebook brings it back.
    std::shared_ptr<const Output> output;
};
struct Notebook {
    Language language = Language::c;
    // A .ccnb file that names C++ inside, as the first C++ notebooks did.
    bool namesLanguage = false;
    Mode mode = Mode::free;
    std::vector<Cell> cells;
};

constexpr std::size_t mostCells = 200;
constexpr std::size_t largestFile = 4 * 1024 * 1024;

int newId();
/** Throws std::runtime_error, with a text for the user, if it is not a notebook. */
Notebook readNotebook(const std::string &file, Language byName);
std::string writeNotebook(const Notebook &notebook);

} // namespace clover
