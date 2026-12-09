idf_component_register(SRCS "main.cpp" INCLUDE_DIRS "." PRIV_REQUIRES bt nvs_flash esp_timer esp_hw_support esp_driver_uart esp_driver_gpio esp_adc)

if(NOT DEFINED KIDO_PROGRAM_SOURCE)
    file(GLOB KIDO_PROGRAM_SOURCE CONFIGURE_DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/kido_program.cpp")
endif()

if(KIDO_PROGRAM_SOURCE)
    target_sources(${COMPONENT_LIB} PRIVATE "${KIDO_PROGRAM_SOURCE}")
    target_compile_definitions(${COMPONENT_LIB} PRIVATE KIDO_HAS_PROGRAM=1)
endif()
