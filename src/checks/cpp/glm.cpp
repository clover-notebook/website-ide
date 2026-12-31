#define GLM_ENABLE_EXPERIMENTAL
#include "glm/glm.hpp"
#include "glm/gtc/constants.hpp"
#include "glm/gtc/epsilon.hpp"
#include "glm/gtc/matrix_transform.hpp"
#include "glm/gtc/noise.hpp"
#include "glm/gtc/packing.hpp"
#include "glm/gtc/quaternion.hpp"
#include "glm/gtc/random.hpp"
#include "glm/gtc/type_ptr.hpp"
#include "glm/gtx/string_cast.hpp"

static bool close(float a, float b) { return glm::epsilonEqual(a, b, 0.0001f); }
template <class T> static bool close(const T &a, const T &b) { return glm::all(glm::epsilonEqual(a, b, 0.0001f)); }

CHECK("vec2, vec3, vec4, ivec3, swizzles by hand, operators") {
    glm::vec3 a(numf(1), 2, 3), b(2);
    glm::vec4 c(a, 1);
    return a * b == glm::vec3(2, 4, 6) && glm::vec2(c) == glm::vec2(1, 2) && glm::vec3(c).z == 3 && a[1] == 2 && glm::ivec3(a) % 2 == glm::ivec3(1, 0, 1) &&
           -a + 1.0f == glm::vec3(0, -1, -2);
}
CHECK("dot, cross, length, distance, normalize, reflect, refract, faceforward") {
    glm::vec3 x(numf(1), 0, 0), y(0, 1, 0);
    return glm::dot(x, y) == 0 && glm::cross(x, y) == glm::vec3(0, 0, 1) && glm::length(glm::vec2(3, 4)) == 5 && close(glm::distance(x, y), 1.41421f) &&
           close(glm::normalize(glm::vec3(0, 5, 0)), y) && glm::reflect(glm::vec3(1, -1, 0), y) == glm::vec3(1, 1, 0) &&
           close(glm::refract(-y, y, 1.5f), -y) && glm::faceforward(y, y, y) == -y;
}
CHECK("mix, clamp, step, smoothstep, fract, mod, sign, min, max, abs, floor") {
    glm::vec2 a(numf(-1.5f), 2.5f);
    return glm::mix(0.0f, 10.0f, 0.25f) == 2.5f && glm::clamp(a, 0.0f, 1.0f) == glm::vec2(0, 1) && glm::step(1.0f, a) == glm::vec2(0, 1) &&
           glm::smoothstep(0.0f, 1.0f, 0.5f) == 0.5f && glm::fract(a) == glm::vec2(0.5f) && glm::mod(a, 2.0f) == glm::vec2(0.5f) && glm::sign(a) == glm::vec2(-1, 1) &&
           glm::max(a, 0.0f).x == 0 && glm::min(a, 0.0f).y == 0 && glm::abs(a).x == 1.5f && glm::floor(a).x == -2;
}
CHECK("radians, degrees, sin, atan, pow, sqrt, inversesqrt, pi") {
    return close(glm::radians(numf(180)), glm::pi<float>()) && close(glm::degrees(glm::half_pi<float>()), 90.0f) && close(glm::sin(glm::vec2(0, glm::half_pi<float>())), glm::vec2(0, 1)) &&
           close(glm::atan(1.0f, 1.0f), glm::quarter_pi<float>()) && glm::pow(2.0f, 5.0f) == 32 && close(glm::inversesqrt(4.0f), 0.5f) && glm::sqrt(16.0f) == 4;
}
CHECK("lessThan, equal, all, any, not_, bvec3") {
    glm::bvec3 lower = glm::lessThan(glm::vec3(numf(1), 5, 3), glm::vec3(3));
    return lower == glm::bvec3(true, false, false) && glm::any(lower) && !glm::all(lower) && glm::all(glm::not_(glm::equal(glm::ivec2(1), glm::ivec2(2))));
}
CHECK("mat3, mat4, transpose, inverse, determinant, outerProduct") {
    glm::mat4 a = glm::translate(glm::mat4(1), glm::vec3(numf(1), 2, 3));
    glm::mat4 one = a * glm::inverse(a);
    return a[3][1] == 2 && glm::transpose(a)[1][3] == 2 && close(one[3], glm::vec4(0, 0, 0, 1)) && glm::determinant(glm::mat3(2)) == 8 &&
           glm::outerProduct(glm::vec2(1, 2), glm::vec2(3, 4))[1][1] == 8;
}
CHECK("translate, rotate, scale, value_ptr, make_vec3") {
    glm::mat4 all = glm::translate(glm::mat4(1), glm::vec3(10, 0, 0));
    all = glm::rotate(all, glm::radians(numf(90)), glm::vec3(0, 0, 1));
    all = glm::scale(all, glm::vec3(2));
    const float numbers[] = {1, 2, 3};
    return close(all * glm::vec4(1, 0, 0, 1), glm::vec4(10, 2, 0, 1)) && glm::value_ptr(all)[12] == 10 && glm::make_vec3(numbers).z == 3;
}
CHECK("lookAt, perspective, ortho, project, unProject") {
    glm::mat4 view = glm::lookAt(glm::vec3(0, 0, numf(5)), glm::vec3(0), glm::vec3(0, 1, 0)), lens = glm::perspective(glm::radians(90.0f), 1.0f, 0.1f, 100.0f);
    glm::vec4 screen(0, 0, 200, 100);
    glm::vec3 middle = glm::project(glm::vec3(0), view, lens, screen), back = glm::unProject(middle, view, lens, screen);
    return close(view * glm::vec4(0, 0, 0, 1), glm::vec4(0, 0, -5, 1)) && close(middle.x, 100.0f) && close(middle.y, 50.0f) &&
           glm::all(glm::epsilonEqual(back, glm::vec3(0), 0.01f)) && close((glm::ortho(0.0f, 10.0f, 0.0f, 10.0f) * glm::vec4(10, 5, 0, 1)).x, 1.0f);
}
CHECK("quat, angleAxis, eulerAngles, slerp, mat4_cast, conjugate") {
    glm::quat turn = glm::angleAxis(glm::radians(numf(90)), glm::vec3(0, 0, 1));
    glm::quat half = glm::slerp(glm::quat(1, 0, 0, 0), turn, 0.5f);
    return close(turn * glm::vec3(1, 0, 0), glm::vec3(0, 1, 0)) && close(glm::eulerAngles(turn).z, glm::half_pi<float>()) && close(glm::angle(half), glm::quarter_pi<float>()) &&
           close(glm::vec3(glm::mat4_cast(turn)[0]), glm::vec3(0, 1, 0)) && close((turn * glm::conjugate(turn)).w, 1.0f);
}
CHECK("packUnorm4x8, unpackUnorm4x8, packHalf1x16, floatBitsToInt, bitCount") {
    return glm::packUnorm4x8(glm::vec4(1, 0, 0, 1)) == 0xff0000ffu && glm::unpackUnorm4x8(0xff000000u).w == 1 && glm::unpackHalf1x16(glm::packHalf1x16(numf(1.5f))) == 1.5f &&
           glm::floatBitsToInt(1.0f) == 0x3f800000 && glm::bitCount(255) == 8;
}
CHECK("perlin, simplex, linearRand, ballRand") {
    float a = glm::perlin(glm::vec2(numf(0.3f), 0.7f)), b = glm::simplex(glm::vec3(0.3f, 0.7f, 0.1f)), c = glm::linearRand(2.0f, 3.0f);
    return a >= -1 && a <= 1 && a != 0 && b >= -1 && b <= 1 && c >= 2 && c <= 3 && glm::length(glm::ballRand(1.0f)) <= 1.0001f;
}
CHECK("to_string") { return glm::to_string(glm::vec2(numf(1), 2)) == "vec2(1.000000, 2.000000)"; }
