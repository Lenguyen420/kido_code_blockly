cmake_minimum_required(VERSION 3.16)
if(NOT DEFINED KIDO_PROGRAM_SOURCE)
    file(GLOB KIDO_PROGRAM_SOURCE CONFIGURE_DEPENDS "${CMAKE_CURRENT_LIST_DIR}/main/kido_program.cpp")
endif()
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(kido_esp32_ble)

if(KIDO_PROGRAM_SOURCE)
    # Blockly uses the default flash sections. Keep its object out of the
    # component archives consumed by ldgen so edits only relink the executable.
    idf_build_get_property(kido_executable EXECUTABLE)
    target_sources(${kido_executable} PRIVATE "${KIDO_PROGRAM_SOURCE}")
    target_include_directories(${kido_executable} PRIVATE "${CMAKE_CURRENT_LIST_DIR}/main")
    target_link_libraries(${kido_executable} PRIVATE idf::esp_driver_gpio idf::esp_adc)
endif()
