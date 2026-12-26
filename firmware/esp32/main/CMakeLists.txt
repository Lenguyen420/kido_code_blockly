idf_component_register(SRCS "main.cpp" "kido_ichi_iot.cpp" INCLUDE_DIRS "."
    PRIV_REQUIRES bt nvs_flash esp_timer esp_hw_support esp_driver_uart esp_driver_gpio esp_driver_ledc esp_driver_rmt esp_driver_i2c esp_adc app_update mbedtls
    esp_wifi esp_event esp_netif mqtt json)

if(KIDO_PROGRAM_SOURCE)
    target_compile_definitions(${COMPONENT_LIB} PRIVATE KIDO_HAS_PROGRAM=1)
endif()
