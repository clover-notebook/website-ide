// The headers and sources that cells use, inside the plugin. CMake writes the
// list, from the same files that the other editors get.
#pragma once
#include <cstddef>

namespace clover {

struct Resource {
    const char *name;
    const unsigned char *data;
    std::size_t size;
};
extern const Resource resources[];
extern const std::size_t resourceCount;

} // namespace clover
