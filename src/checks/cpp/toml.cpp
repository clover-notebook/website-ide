#include "toml++/toml.hpp"
#include <fstream>
#include <sstream>
#include <string>
using namespace std::string_literals;
using namespace std::string_view_literals;

static const char *settings = R"(
title = "Clover"
[window]
width = 1280
scale = 1.5
full = false
colors = ["mint", "jade"]
[[file]]
name = "main.c"
[[file]]
name = "list.c"
opened = 2026-12-31T08:30:00Z
)";

CHECK("parse, at_path, value, value_or") {
    toml::table data = toml::parse(str(settings));
    return data["title"].value<std::string>() == "Clover" && data["window"]["width"].value_or(0) == 1280 &&
           data["window"]["scale"].value<double>() == 1.5 && data["window"]["missing"].value_or("none"sv) == "none" &&
           data.at_path("file[1].name").value_or(""sv) == "list.c" && !data["title"].value<int>();
}
CHECK("table: contains, get, get_as, insert, insert_or_assign, emplace, erase, size") {
    toml::table data{{"a", 1}, {"b", "two"}};
    data.insert("a", 5), data.insert_or_assign("b", 2.5), data.emplace<std::string>("c", "three");
    bool good = data.size() == 3 && data["a"].value_or(0) == 1 && data.get_as<double>("b")->get() == 2.5 && data.contains("c") && !data.get("d");
    data.erase("a");
    return good && data.size() == 2;
}
CHECK("array: push_back, insert, erase, for_each, is_homogeneous") {
    toml::array list{1, 2, 3};
    int sum = 0;
    list.push_back(4), list.insert(list.begin(), 10), list.erase(list.begin() + 1);
    list.for_each([&](const toml::value<int64_t> &number) { sum += static_cast<int>(number.get()); });
    bool same_kind = list.is_homogeneous<int64_t>();
    list.push_back("text");
    return sum == 19 && list.size() == 5 && same_kind && !list.is_homogeneous();
}
CHECK("node: type, is_table, is_array, is_string, is_integer, is_floating_point, is_boolean, as_table, as_array") {
    toml::table data = toml::parse(str(settings));
    auto window = data["window"];
    return window.is_table() && window["colors"].is_array() && window["width"].is_integer() && window["scale"].is_floating_point() &&
           window["full"].is_boolean() && data["title"].is_string() && data["title"].type() == toml::node_type::string &&
           data["file"].as_array()->size() == 2 && window.as_table()->size() == 4;
}
CHECK("date, time, date_time") {
    toml::table data = toml::parse(str("a = 2026-12-31\nb = 08:30:01.5\nc = 2026-12-31T08:30:00+01:30"));
    auto a = data["a"].value<toml::date>();
    auto b = data["b"].value<toml::time>();
    auto c = data["c"].value<toml::date_time>();
    return a == toml::date{2026, 12, 31} && b->second == 1 && b->nanosecond == 500000000 && c->offset->minutes == 90;
}
CHECK("parse_error, source") {
    try {
        (void)toml::parse(str("a = 1\nb = = 2"), "settings.toml");
    } catch (const toml::parse_error &error) {
        return error.source().begin.line == 2 && *error.source().path == "settings.toml" && !error.description().empty();
    }
    return false;
}
CHECK("parse_file") {
    std::ofstream("check.toml") << settings;
    toml::table data = toml::parse_file("check.toml");
    std::remove("check.toml");
    return data["title"].value_or(""s) == "Clover";
}
CHECK("operator<<, toml_formatter, json_formatter, yaml_formatter") {
    toml::table data{{"a", 1}, {"list", toml::array{true, "x"}}};
    std::stringstream plain, json, yaml;
    plain << data;
    json << toml::json_formatter{data, toml::json_formatter::default_flags & ~toml::format_flags::indentation};
    yaml << toml::yaml_formatter{data};
    return toml::parse(plain.str()) == data && plain.str() == "a = 1\nlist = [ true, 'x' ]" && json.str().find("\"a\" : 1") != std::string::npos &&
           yaml.str().find("a: 1") != std::string::npos;
}
CHECK("inline tables, hexadecimal, multi-line text") {
    toml::table data = toml::parse(str("point = {x = 0x10, y = 1_000}\ntext = \"\"\"\none\ntwo\"\"\""));
    return data["point"]["x"].value_or(0) == 16 && data["point"]["y"].value_or(0) == 1000 && data["text"].value_or(""sv) == "one\ntwo" &&
           data["point"].as_table()->is_inline();
}
