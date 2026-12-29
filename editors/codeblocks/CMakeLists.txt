# Builds the plugin for Code::Blocks. README.md says how.
cmake_minimum_required(VERSION 3.20)
project(CodeBlocksNotebooks VERSION 0.1.0 LANGUAGES CXX)

set(CODEBLOCKS_SOURCE "" CACHE PATH "The folder src of the source code of Code::Blocks 25.03")
set(CODEBLOCKS_PROGRAM "" CACHE PATH "Windows: the folder of Code::Blocks itself, with codeblocks.dll")
set(WX_INCLUDE "" CACHE PATH "Windows: the folder include of the source code of wxWidgets 3.2.7")
set(LIBRARIES "${CMAKE_CURRENT_SOURCE_DIR}/../../libraries" CACHE PATH "The folder libraries, which npm test downloads")
set(CELLS "${CMAKE_CURRENT_SOURCE_DIR}/../cells" CACHE PATH "The folder with clover_cells.c")

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_EXTENSIONS ON)
if(NOT CMAKE_BUILD_TYPE)
  set(CMAKE_BUILD_TYPE Release)
endif()

file(GLOB CORE CONFIGURE_DEPENDS src/core/*.cpp)
file(GLOB UI CONFIGURE_DEPENDS src/ui/*.cpp)

# The parts without a window, for tests/core.test.mjs
add_executable(core tests/core.cpp ${CORE})
target_compile_options(core PRIVATE -Wall -Wextra)

if(CODEBLOCKS_SOURCE)
  # What cells can include, and what is linked into them
  set(OWN "${CMAKE_CURRENT_BINARY_DIR}/own")
  set(RESOURCES
    include/plot.h=${LIBRARIES}/clover/plot/plot.h
    include/picture.h=${LIBRARIES}/clover/picture/picture.h
    include/sound.h=${LIBRARIES}/clover/sound/sound.h
    include/stats.h=${LIBRARIES}/clover/stats/stats.h
    include/stb_ds.h=${LIBRARIES}/stb/stb_ds.h
    include/cJSON.h=${LIBRARIES}/cjson/cJSON.h
    include/raymath.h=${LIBRARIES}/raymath/raymath.h
    clover_cells.c=${CELLS}/clover_cells.c
    clover_clocks.c=${CELLS}/clover_clocks.c
    cJSON.c=${LIBRARIES}/cjson/cJSON.c
    stb_ds.c=${CMAKE_CURRENT_SOURCE_DIR}/src/stb_ds.c)
  set(FILES ${RESOURCES})
  list(TRANSFORM FILES REPLACE "^[^=]+=" "")
  list(JOIN RESOURCES "|" RESOURCE_LIST)
  set(RESOURCE_CODE "${CMAKE_CURRENT_BINARY_DIR}/resources.cpp")
  add_custom_command(OUTPUT "${RESOURCE_CODE}"
    COMMAND ${CMAKE_COMMAND} "-DRESOURCES=${RESOURCE_LIST}" "-DTO=${RESOURCE_CODE}" -P "${CMAKE_CURRENT_SOURCE_DIR}/resources.cmake"
    DEPENDS ${FILES} resources.cmake VERBATIM)

  add_library(notebooks MODULE ${CORE} ${UI} "${RESOURCE_CODE}")
  # Code::Blocks only installs a library with the name of the package.
  set_target_properties(notebooks PROPERTIES PREFIX "")
  target_include_directories(notebooks PRIVATE src)
  # Their headers give many warnings of their own.
  target_include_directories(notebooks SYSTEM PRIVATE
    "${CODEBLOCKS_SOURCE}/include" "${CODEBLOCKS_SOURCE}/include/tinyxml"
    "${CODEBLOCKS_SOURCE}/sdk/wxscintilla/include"
    "${CODEBLOCKS_SOURCE}/include/scripting/include" "${CODEBLOCKS_SOURCE}/include/scripting/bindings")
  target_compile_options(notebooks PRIVATE -Wall -Wextra)
  if(WIN32)
    # Building wxWidgets would put it there. Code::Blocks uses it unchanged.
    # Code::Blocks builds wxWidgets without what is only there for version 3.0. With
    # it, calls to wxWidgets would reach the wrong functions.
    file(READ "${WX_INCLUDE}/wx/msw/setup.h" WX_SETUP)
    string(REPLACE "define WXWIN_COMPATIBILITY_3_0 1" "define WXWIN_COMPATIBILITY_3_0 0" WX_SETUP "${WX_SETUP}")
    file(CONFIGURE OUTPUT wx/setup.h CONTENT "${WX_SETUP}" @ONLY)
    target_include_directories(notebooks SYSTEM PRIVATE "${CMAKE_CURRENT_BINARY_DIR}" "${WX_INCLUDE}")
    # As Code::Blocks builds its own plugins
    target_compile_definitions(notebooks PRIVATE
      HAVE_W32API_H __WXMSW__ _WIN64 WXUSINGDLL wxUSE_UNICODE BUILDING_PLUGIN)
    target_compile_options(notebooks PRIVATE -pipe -mthreads -fmessage-length=0 -fexceptions)
    file(GLOB WX_DLL "${CODEBLOCKS_PROGRAM}/wxmsw32u_gcc_custom.dll")
    target_link_libraries(notebooks PRIVATE "${CODEBLOCKS_PROGRAM}/codeblocks.dll" "${WX_DLL}")
    target_link_options(notebooks PRIVATE -mthreads -static -Wl,--enable-auto-import -s)
    set(SYSTEM windows)
  else()
    find_program(WX_CONFIG wx-config REQUIRED)
    execute_process(COMMAND ${WX_CONFIG} --cxxflags all OUTPUT_VARIABLE WX_FLAGS OUTPUT_STRIP_TRAILING_WHITESPACE COMMAND_ERROR_IS_FATAL ANY)
    separate_arguments(WX_FLAGS)
    target_compile_options(notebooks PRIVATE ${WX_FLAGS})
    # The functions of Code::Blocks and wxWidgets are there once it runs.
    set(SYSTEM linux)
  endif()

  configure_file(manifest.xml.in manifest.xml @ONLY)
  # A .cbplugin is a ZIP with the library and another ZIP with the manifest.
  set(PACKAGE "${CMAKE_CURRENT_BINARY_DIR}/notebooks-${PROJECT_VERSION}-codeblocks-25.03-${SYSTEM}.cbplugin")
  add_custom_command(TARGET notebooks POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E tar cf notebooks.zip --format=zip manifest.xml
    COMMAND ${CMAKE_COMMAND} -E tar cf "${PACKAGE}" --format=zip notebooks.zip $<TARGET_FILE_NAME:notebooks>
    WORKING_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}" VERBATIM)
endif()
