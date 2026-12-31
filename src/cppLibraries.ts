import { msg } from "./i18n/translate.ts";

// The libraries that only C++ programs can use. Their examples are in
// cppExamples.ts, and their checks in checks/cpp/, by the name of the header.
export const cppLibraries = [
  {
    header: "nlohmann/json.hpp",
    name: "JSON for Modern C++",
    group: "Data & formats",
    description: msg(
      "Reads and writes JSON as if it were a part of C++, and turns it into your own structures and back. Version 3.12.0.",
    ),
    keywords: "json parse dump nlohmann serialize",
  },
  {
    header: "toml++/toml.hpp",
    name: "toml++",
    group: "Data & formats",
    description: msg(
      "Reads and writes TOML, a format for settings that people edit by hand. Needs C++17 or newer. Version 3.5.3.",
    ),
    keywords: "toml config settings parse",
  },
  {
    header: "fmt/format.h",
    name: "{fmt}",
    group: "Data & formats",
    description: msg(
      "Puts values into text with short patterns, like std::format, also in color and in older versions of C++. Version 12.2.1.",
    ),
    keywords: "fmt print format color text fmtlib",
  },
  {
    header: "magic_enum/magic_enum.hpp",
    name: "Magic Enum",
    group: "Data & formats",
    description: msg(
      "Turns the values of an enum into their names and back, without a list to write. Needs C++17 or newer. Version 0.10.0.",
    ),
    keywords: "enum name string reflection enum_cast enum_name",
  },
  {
    header: "Eigen/Dense",
    name: "Eigen",
    group: "Mathematics",
    description: msg(
      "Matrices and vectors of any size: solve equations, find eigenvalues and fit curves to data. Version 5.0.1.",
    ),
    keywords: "matrix vector linear algebra solve inverse eigenvalues svd",
  },
  {
    header: "glm/glm.hpp",
    name: "GLM",
    group: "Mathematics",
    description: msg(
      "Vectors and matrices for 3D graphics, with the names of OpenGL’s own language: turn, move and project. Version 1.0.3.",
    ),
    keywords: "vec3 mat4 vector matrix quaternion opengl perspective rotate",
  },
  {
    header: "doctest/doctest.h",
    name: "doctest",
    group: "Testing",
    description: msg(
      "Tests in the same file as the code. CHECK shows both sides of a comparison that fails. Version 2.5.3.",
    ),
    keywords: "CHECK TEST_CASE SUBCASE REQUIRE unit test framework",
  },
] as const;

export const isCppLibrary = (header: string) =>
  cppLibraries.some((library) => library.header === header);
