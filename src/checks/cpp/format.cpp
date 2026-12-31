#include "fmt/format.h"
#include "fmt/args.h"
#include "fmt/chrono.h"
#include "fmt/color.h"
#include "fmt/compile.h"
#include "fmt/ostream.h"
#include "fmt/printf.h"
#include "fmt/ranges.h"
#include "fmt/std.h"
#include "fmt/xchar.h"
#include <map>
#include <optional>
#include <vector>

struct Point {
    int x, y;
};
template <> struct fmt::formatter<Point> : fmt::formatter<int> {
    template <class Context> auto format(Point point, Context &context) const {
        fmt::format_to(context.out(), "(");
        fmt::formatter<int>::format(point.x, context);
        fmt::format_to(context.out(), ", ");
        fmt::formatter<int>::format(point.y, context);
        return fmt::format_to(context.out(), ")");
    }
};
struct Named {
    const char *name;
    friend std::ostream &operator<<(std::ostream &out, Named value) { return out << "<" << value.name << ">"; }
};

CHECK("format") {
    return fmt::format("{} {:>5}|{:<4}|{:^5}|{:*^7}", 1, 2, 'x', "a", true) == "1     2|x   |  a  |*true**" &&
           fmt::format("{1} {0}", "a", "b") == "b a" && fmt::format("{{}}") == "{}";
}
CHECK("numbers") {
    return fmt::format("{:#x} {:08b} {:+d} {:o}", 255, 5, 3, 8) == "0xff 00000101 +3 10" && fmt::format("{:.3f} {:e} {}", num(3.14159), 1500.0, 0.1) == "3.142 1.500000e+03 0.1" &&
           fmt::format("{:{}.{}f}", num(2.5), 8, 2) == "    2.50";
}
CHECK("print, println, fmt::color, fg, bg, emphasis, styled") {
    // prints: a 1
    fmt::print("a {}", 1);
    fmt::println("");
    return fmt::format(fg(fmt::color::red) | fmt::emphasis::bold, "x") == "\x1b[1m\x1b[38;2;255;000;000mx\x1b[0m" &&
           fmt::format("{}", fmt::styled(1, bg(fmt::terminal_color::blue))) == "\x1b[44m1\x1b[0m";
}
CHECK("format_to, format_to_n, formatted_size, memory_buffer, to_string") {
    fmt::memory_buffer out;
    fmt::format_to(std::back_inserter(out), "{}-{}", 1, 2);
    char small[4] = "";
    auto end = fmt::format_to_n(small, 3, "{}", 123456);
    return fmt::to_string(out) == "1-2" && end.size == 6 && !memcmp(small, "123", 4) && fmt::formatted_size("{}", 1000) == 4 && fmt::to_string(42) == "42";
}
CHECK("formatter") { return fmt::format("{} {:02}", Point{1, 2}, Point{3, 4}) == "(1, 2) (03, 04)"; }
CHECK("runtime, format_error, vformat, make_format_args") {
    bool failed = false;
    int seven = 7;
    try {
        (void)fmt::format(fmt::runtime("{:s}"), 5);
    } catch (const fmt::format_error &) {
        failed = true;
    }
    return failed && fmt::vformat("<{}>", fmt::make_format_args(seven)) == "<7>";
}
CHECK("arg, dynamic_format_arg_store") {
    fmt::dynamic_format_arg_store<fmt::format_context> store;
    store.push_back(1);
    store.push_back("two");
    return fmt::format("{name}: {n}", fmt::arg("name", "a"), fmt::arg("n", 5)) == "a: 5" && fmt::vformat("{} {}", store) == "1 two";
}
CHECK("ranges.h: containers, join") {
    std::vector<int> list = {1, 2, 3};
    std::map<std::string, int> ages = {{"Ada", 36}};
    return fmt::format("{} {}", list, ages) == R"([1, 2, 3] {"Ada": 36})" && fmt::format("{:02}", fmt::join(list, "/")) == "01/02/03" &&
           fmt::format("{::#x}", list) == "[0x1, 0x2, 0x3]" && fmt::format("{}", std::make_tuple(1, 'a')) == "(1, 'a')";
}
CHECK("chrono.h") {
    using namespace std::chrono;
    std::tm day{};
    day.tm_year = 126, day.tm_mon = 11, day.tm_mday = 31;
    return fmt::format("{} {:%H:%M:%S}", 42ms, 3661s) == "42ms 01:01:01" && fmt::format("{:%Y-%m-%d}", day) == "2026-12-31";
}
CHECK("std.h: optional, exceptions") {
    return fmt::format("{} {}", std::optional<int>(5), std::optional<int>()) == "optional(5) none" &&
           fmt::format("{}", std::runtime_error("oh")) == "oh";
}
CHECK("ostream.h: streamed, print") {
    std::ostringstream out;
    fmt::print(out, "{:>5}", fmt::streamed(Named{"a"}));
    return out.str() == "  <a>";
}
CHECK("printf.h: sprintf, printf") {
    // prints: 007
    fmt::printf("%03d", 7);
    return fmt::sprintf("%s %.1f %x", "a", 2.55, 255) == "a 2.5 ff";
}
CHECK("compile.h: FMT_COMPILE") { return fmt::format(FMT_COMPILE("{}+{}"), 1, 2) == "1+2"; }
CHECK("xchar.h: wide text") { return fmt::format(L"{:>3}", 5) == L"  5"; }
