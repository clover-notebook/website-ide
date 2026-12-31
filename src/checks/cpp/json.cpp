#include "nlohmann/json.hpp"
#include <fstream>
#include <iostream>
#include <map>
#include <optional>
#include <string>
#include <vector>
using json = nlohmann::json;

struct Song {
    std::string title;
    int seconds;
    std::vector<std::string> tags;
    NLOHMANN_DEFINE_TYPE_INTRUSIVE(Song, title, seconds, tags)
};
struct Place {
    double x, y;
};
void to_json(json &out, const Place &place) { out = {place.x, place.y}; }
void from_json(const json &in, Place &place) { in.at(0).get_to(place.x), in.at(1).get_to(place.y); }
enum class Tone { minor, major };
NLOHMANN_JSON_SERIALIZE_ENUM(Tone, {{Tone::minor, "minor"}, {Tone::major, "major"}})

CHECK("parse, dump, type_name") {
    json data = json::parse(str(R"({"b": [1, 2.5, null, true], "a": "\u00e9"})"));
    return data.dump() == "{\"a\":\"\xC3\xA9\",\"b\":[1,2.5,null,true]}" && data["b"].dump(1) == "[\n 1,\n 2.5,\n null,\n true\n]" &&
           data.dump(-1, ' ', true) == R"({"a":"\u00e9","b":[1,2.5,null,true]})" && std::string(data["b"].type_name()) == "array";
}
CHECK("parse_error, accept") {
    try {
        (void)json::parse(str("[1, 2"));
    } catch (const json::parse_error &error) {
        return error.byte == 6 && !json::accept("[1,]") && json::accept("[1]") && json::parse("nope", nullptr, false).is_discarded();
    }
    return false;
}
CHECK("comments") { return json::parse(str("[1, /* two */ 3] // end"), nullptr, true, true).size() == 2; }
CHECK("operator[], at, value, contains, find, count") {
    json data = {{"name", "clover"}, {"leaves", 4}};
    data["color"]["dark"] = "mint";
    bool missing = false;
    try {
        (void)data.at("root");
    } catch (const json::out_of_range &) {
        missing = true;
    }
    return missing && data.at("leaves") == 4 && data.value("roots", 7) == 7 && data.contains("color") && data.find("x") == data.end() &&
           data.count("name") == 1 && data["color"]["dark"] == "mint";
}
CHECK("type_error") {
    json data = "text";
    try {
        (void)data.get<int>();
    } catch (const json::type_error &error) {
        return error.id == 302;
    }
    return false;
}
CHECK("get, get_to, conversions of containers") {
    std::map<std::string, std::vector<int>> all = {{"even", {2, 4}}, {"odd", {1, 3}}};
    json data = all;
    std::vector<int> odd;
    data["odd"].get_to(odd);
    return data.get<decltype(all)>() == all && odd == std::vector<int>{1, 3} && json(std::make_pair(1, "a")).dump() == R"([1,"a"])";
}
CHECK("is_null, is_boolean, is_number, is_number_integer, is_number_float, is_string, is_array, is_object") {
    json all = {nullptr, true, num(5), numf(1.5), "a", json::array(), json::object()};
    return all[0].is_null() && all[1].is_boolean() && all[2].is_number() && all[2].is_number_float() && all[3].is_number_float() &&
           json(3).is_number_integer() && all[4].is_string() && all[5].is_array() && all[6].is_object();
}
CHECK("push_back, emplace_back, insert, erase, clear, size, empty") {
    json list = json::array();
    list.push_back(1), list += 2, list.emplace_back("three"), list.insert(list.begin(), 0), list.erase(1);
    json object = {{"a", 1}, {"b", 2}};
    object.erase("a");
    json gone = list;
    gone.clear();
    return list.dump() == R"([0,2,"three"])" && object.size() == 1 && gone.empty();
}
CHECK("items, iterators") {
    std::string text;
    json data = {{"x", 1}, {"y", 2}};
    for (auto &[key, value] : data.items()) text += key + value.dump();
    for (auto place = data.begin(); place != data.end(); ++place) text += place.key();
    return text == "x1y2xy";
}
CHECK("NLOHMANN_DEFINE_TYPE_INTRUSIVE") {
    json data = Song{"Fern", 184, {"calm"}};
    Song back = json::parse(data.dump()).get<Song>();
    return back.title == "Fern" && back.seconds == 184 && back.tags.at(0) == "calm";
}
CHECK("to_json, from_json, NLOHMANN_JSON_SERIALIZE_ENUM") {
    json data = {{"at", Place{1.5, 2}}, {"tone", Tone::major}};
    return data.dump() == R"({"at":[1.5,2.0],"tone":"major"})" && data["at"].get<Place>().y == 2 && data["tone"].get<Tone>() == Tone::major;
}
CHECK("json_pointer, flatten, unflatten") {
    json data = json::parse(str(R"({"a": {"b": [10, 20]}})"));
    using namespace nlohmann::literals;
    return data["/a/b/1"_json_pointer] == 20 && data.flatten()["/a/b/0"] == 10 && data.flatten().unflatten() == data;
}
CHECK("diff, patch, merge_patch") {
    json before = {{"a", 1}, {"b", 2}}, after = {{"a", 1}, {"c", 3}};
    json merged = before;
    merged.merge_patch({{"b", nullptr}, {"c", 3}});
    return before.patch(json::diff(before, after)) == after && merged == after;
}
CHECK("to_cbor, from_cbor, to_msgpack, from_msgpack, to_ubjson, from_ubjson, to_bson, from_bson") {
    json data = {{"n", whole(300)}, {"list", {1, "two"}}};
    return json::to_msgpack(json(7)).size() == 1 && json::from_cbor(json::to_cbor(data)) == data &&
           json::from_msgpack(json::to_msgpack(data)) == data && json::from_ubjson(json::to_ubjson(data)) == data &&
           json::from_bson(json::to_bson(data)) == data;
}
CHECK("ordered_json, update") {
    nlohmann::ordered_json data = {{"z", 1}, {"a", 2}};
    data.update({{"a", 5}, {"m", 6}});
    return data.dump() == R"({"z":1,"a":5,"m":6})";
}
CHECK("operator<<, operator>>") {
    // prints: {\"a\":1}
    std::ofstream("check.json") << json{{"a", 1}};
    json data;
    std::ifstream("check.json") >> data;
    std::cout << data;
    std::remove("check.json");
    return data["a"] == 1;
}
CHECK("sax_parse") {
    struct Counter : nlohmann::json_sax<json> {
        int numbers = 0, keys = 0;
        bool null() override { return true; }
        bool boolean(bool) override { return true; }
        bool number_integer(number_integer_t) override { return ++numbers; }
        bool number_unsigned(number_unsigned_t) override { return ++numbers; }
        bool number_float(number_float_t, const string_t &) override { return ++numbers; }
        bool string(string_t &) override { return true; }
        bool binary(binary_t &) override { return true; }
        bool start_object(std::size_t) override { return true; }
        bool key(string_t &) override { return ++keys; }
        bool end_object() override { return true; }
        bool start_array(std::size_t) override { return true; }
        bool end_array() override { return true; }
        bool parse_error(std::size_t, const std::string &, const nlohmann::detail::exception &) override { return false; }
    } counter;
    return json::sax_parse(str(R"({"a": [1, -2, 3.5]})"), &counter) && counter.numbers == 3 && counter.keys == 1;
}
