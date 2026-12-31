#include "magic_enum/magic_enum.hpp"
#include "magic_enum/magic_enum_bitwise.hpp"
#include "magic_enum/magic_enum_containers.hpp"
#include "magic_enum/magic_enum_flags.hpp"
#include "magic_enum/magic_enum_fuse.hpp"
#include "magic_enum/magic_enum_iostream.hpp"
#include "magic_enum/magic_enum_switch.hpp"
#include "magic_enum/magic_enum_utility.hpp"
#include <sstream>

enum class Color { red = -10, green = 0, blue = 10 };
enum Shape { circle, square };
enum class Access { read = 1, write = 2, run = 4 };
enum class Large { small = 1, huge = 900 };
template <> struct magic_enum::customize::enum_range<Large> {
    static constexpr int min = 0, max = 1000;
};
template <> struct magic_enum::customize::enum_range<Access> {
    static constexpr bool is_flags = true;
};
template <> constexpr magic_enum::customize::customize_t magic_enum::customize::enum_name<Shape>(Shape value) noexcept {
    return value == circle ? customize_t("round") : default_tag;
}

CHECK("enum_name, enum_type_name") {
    Color color = whole(1) ? Color::blue : Color::red;
    return magic_enum::enum_name(color) == "blue" && magic_enum::enum_name(static_cast<Color>(5)).empty() && magic_enum::enum_type_name<Color>() == "Color" &&
           magic_enum::enum_name<Color::red>() == "red";
}
CHECK("enum_cast, case_insensitive, enum_contains") {
    return magic_enum::enum_cast<Color>(str("green")) == Color::green && !magic_enum::enum_cast<Color>("pink") &&
           magic_enum::enum_cast<Color>("BLUE", magic_enum::case_insensitive) == Color::blue && magic_enum::enum_cast<Color>(-10) == Color::red &&
           magic_enum::enum_contains<Color>("red") && !magic_enum::enum_contains<Color>(1);
}
CHECK("enum_values, enum_names, enum_entries, enum_count, enum_value, enum_index, enum_integer") {
    constexpr auto entries = magic_enum::enum_entries<Color>();
    return magic_enum::enum_count<Color>() == 3 && magic_enum::enum_values<Color>()[1] == Color::green && magic_enum::enum_names<Color>()[2] == "blue" &&
           entries[0].second == "red" && magic_enum::enum_value<Color>(2) == Color::blue && magic_enum::enum_index(Color::blue) == 2 &&
           magic_enum::enum_integer(Color::red) == -10;
}
CHECK("customize::enum_range, customize::enum_name") {
    return magic_enum::enum_name(Large::huge) == "huge" && magic_enum::enum_name(circle) == "round" && magic_enum::enum_name(square) == "square";
}
CHECK("enum_flags_name, enum_flags_cast, enum_flags_contains, bitwise_operators") {
    using namespace magic_enum::bitwise_operators;
    Access both = Access::read | Access::run;
    return magic_enum::enum_flags_name(both) == "read|run" && magic_enum::enum_flags_cast<Access>("read|write") == (Access::read | Access::write) &&
           magic_enum::enum_flags_contains(both) && !magic_enum::enum_flags_contains(static_cast<Access>(8)) && (both & Access::write) == Access{};
}
CHECK("ostream_operators, istream_operators") {
    using magic_enum::iostream_operators::operator<<;
    using magic_enum::iostream_operators::operator>>;
    std::stringstream text;
    Color color = Color::red;
    text << Color::blue;
    text >> color;
    return color == Color::blue;
}
CHECK("containers::array, containers::set, containers::bitset") {
    magic_enum::containers::array<Color, int> prices{};
    prices[Color::blue] = 5;
    magic_enum::containers::set<Color> seen{Color::green, Color::green};
    magic_enum::containers::bitset<Color> on;
    on.set(Color::red);
    return prices.at(Color::blue) == 5 && prices[Color::red] == 0 && seen.size() == 1 && seen.contains(Color::green) && on.test(Color::red) && on.count() == 1;
}
CHECK("enum_for_each, enum_next_value, enum_prev_value, enum_next_value_circular") {
    int sum = 0;
    magic_enum::enum_for_each<Color>([&](auto color) { sum += magic_enum::enum_integer(Color(color)) + 1; });
    return sum == 3 && magic_enum::enum_next_value(Color::green) == Color::blue && !magic_enum::enum_next_value(Color::blue) &&
           magic_enum::enum_prev_value(Color::green) == Color::red && magic_enum::enum_next_value_circular(Color::blue) == Color::red;
}
CHECK("enum_switch, enum_fuse") {
    int answer = magic_enum::enum_switch([](auto color) { return int(Color(color)) + 1; }, whole(1) ? Color::blue : Color::red);
    switch (magic_enum::enum_fuse(Color::red, square).value()) {
    case magic_enum::enum_fuse(Color::red, square).value(): return answer == 11;
    default: return false;
    }
}
