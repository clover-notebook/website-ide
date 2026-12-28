// Reads and writes JSON exactly as Clover Notebook does, so that a notebook that
// was saved here and there differs only where someone changed it.
#pragma once
#include <memory>
#include <string>
#include <utility>
#include <vector>

namespace clover {

class Json {
public:
    enum class Kind { null, boolean, number, text, list, object };
    using Members = std::vector<std::pair<std::string, Json>>;

    Json() = default;
    Json(bool value) : kind(Kind::boolean), flag(value) {}
    Json(double value) : kind(Kind::number), value(value) {}
    Json(int value) : Json(static_cast<double>(value)) {}
    Json(std::string value) : kind(Kind::text), words(std::move(value)) {}
    Json(const char *value) : Json(std::string(value)) {}
    static Json list() { return of(Kind::list); }
    static Json object() { return of(Kind::object); }

    bool is(Kind other) const { return kind == other; }
    bool truth() const { return kind == Kind::boolean && flag; }
    double number() const { return value; }
    const std::string &text() const { return words; }
    const std::vector<Json> &items() const { return elements; }
    const Members &members() const { return fields; }
    /** A member of an object, or null. The last one counts if it is there twice. */
    const Json *find(const std::string &name) const;

    void add(Json item) { elements.push_back(std::move(item)); }
    void set(std::string name, Json item) { fields.emplace_back(std::move(name), std::move(item)); }

    /** Throws std::runtime_error if the text is not valid JSON. */
    static Json parse(const std::string &source);
    /** With two spaces for each level, and the values of a chart on one line. */
    std::string write() const;

private:
    static Json of(Kind kind) {
        Json made;
        made.kind = kind;
        return made;
    }
    void write(std::string &to, int depth, bool oneLine) const;

    Kind kind = Kind::null;
    bool flag = false;
    double value = 0;
    std::string words;
    std::vector<Json> elements;
    Members fields;
};

/** A number as JavaScript writes it: the fewest digits that give it back. */
std::string numberText(double value);
/** Reads a number with a decimal point, whatever the language of the computer is. */
double numberOf(const std::string &text);
/** Rounded to this many digits, like toPrecision. */
double shortened(double value, int digits);

} // namespace clover
