#define DOCTEST_CONFIG_IMPLEMENT
#define DOCTEST_CONFIG_NO_SHORT_MACRO_NAMES
#include "doctest/doctest.h"
#include <sstream>
#include <stdexcept>
#include <vector>

/* The tests below fail and pass on purpose. Each check runs some of them. */
static int entered;
DOCTEST_TEST_CASE("good: assertions") {
    DOCTEST_CHECK(1 + 1 == 2);
    DOCTEST_REQUIRE(true);
    DOCTEST_WARN(true);
    DOCTEST_CHECK_FALSE(false);
    DOCTEST_CHECK_EQ(1, 1);
    DOCTEST_CHECK_NE(1, 2);
    DOCTEST_CHECK_LT(1, 2);
    DOCTEST_CHECK_GE(2, 2);
    DOCTEST_CHECK(0.1 + 0.2 == doctest::Approx(0.3));
}
DOCTEST_TEST_CASE("good: exceptions") {
    DOCTEST_CHECK_THROWS(throw 1);
    DOCTEST_CHECK_THROWS_AS(throw std::runtime_error("oh"), std::runtime_error);
    DOCTEST_CHECK_THROWS_WITH(throw std::runtime_error("oh"), "oh");
    DOCTEST_CHECK_NOTHROW((void)0);
}
DOCTEST_TEST_CASE("sections") {
    entered++;
    DOCTEST_SUBCASE("one") { entered += 10; }
    DOCTEST_SUBCASE("two") { entered += 100; }
}
DOCTEST_TEST_CASE("bad: value") {
    int leaves = 3;
    DOCTEST_CAPTURE(leaves);
    DOCTEST_CHECK(leaves == 4);
}
DOCTEST_TEST_CASE("bad: exception") { throw std::runtime_error("lost"); }
DOCTEST_TEST_CASE("bad: require") {
    DOCTEST_REQUIRE(false);
    entered = -1;
}
DOCTEST_TEST_CASE("expected" * doctest::should_fail()) { DOCTEST_FAIL("as planned"); }
DOCTEST_TEST_CASE("left out" * doctest::skip()) { entered = -1; }
struct Garden {
    std::vector<int> beds{1, 2};
};
DOCTEST_TEST_CASE_FIXTURE(Garden, "fixture") { DOCTEST_CHECK(beds.size() == 2); }
DOCTEST_TEST_CASE_TEMPLATE("types", T, int, double) { DOCTEST_CHECK(T(2) + T(2) == T(4)); entered++; }
DOCTEST_TEST_SUITE("suite") {
    DOCTEST_TEST_CASE("inside") { entered = 7; }
}

/* Runs the tests with this name and returns what they print. */
static int result;
static std::string run(const char *names, const char *option = "test-case") {
    doctest::Context context;
    std::ostringstream out;
    context.setOption(option, names);
    context.setOption("no-colors", true);
    context.setCout(&out);
    entered = 0;
    result = context.run();
    return out.str();
}
static bool has(const std::string &text, const char *part) { return text.find(part) != std::string::npos; }

CHECK("CHECK, REQUIRE, WARN, CHECK_FALSE, CHECK_EQ, CHECK_NE, CHECK_LT, CHECK_GE, Approx") {
    std::string out = run("good: assertions");
    return result == 0 && has(out, "1 passed") && has(out, "Status: SUCCESS!");
}
CHECK("CHECK_THROWS, CHECK_THROWS_AS, CHECK_THROWS_WITH, CHECK_NOTHROW") { return run("good: exceptions"), result == 0; }
CHECK("SUBCASE") { return run("sections"), entered == 112; }
CHECK("CAPTURE, failed CHECK") {
    std::string out = run("bad: value");
    return result == 1 && has(out, "values: CHECK( 3 == 4 )") && has(out, "leaves := 3");
}
CHECK("exception in a test") { return has(run("bad: exception"), "lost") && result == 1; }
CHECK("failed REQUIRE") { return run("bad: require"), result == 1 && entered == 0; }
CHECK("FAIL, should_fail, skip") { return run("expected"), result == 0 && (run("left out"), entered == 0); }
CHECK("TEST_CASE_FIXTURE, TEST_CASE_TEMPLATE, TEST_SUITE") {
    bool good = (run("fixture"), result == 0) && (run("types*"), entered == 2);
    run("suite", "test-suite");
    return good && entered == 7;
}
