#pragma once

#include <array>
#include "driver/rmt_tx.h"
#include "kido_idf_program.hpp"
#include "soc/soc_caps.h"

template<int Pin, size_t Count>
class KidoRgbStrip {
    static_assert(kido_available_pin(Pin) && GPIO_IS_VALID_OUTPUT_GPIO(Pin), "RGB strip requires an output GPIO");
    inline static std::array<rmt_symbol_word_t, Count * 24 + 1> frame{};
    rmt_channel_handle_t tx = nullptr;
    rmt_encoder_handle_t encoder = nullptr;
    bool enabled = false;

public:
    KidoRgbStrip() = default;
    KidoRgbStrip(const KidoRgbStrip&) = delete;
    KidoRgbStrip& operator=(const KidoRgbStrip&) = delete;
    ~KidoRgbStrip() {
        if (enabled) rmt_disable(tx);
        if (encoder) rmt_del_encoder(encoder);
        if (tx) rmt_del_channel(tx);
    }

    bool begin() {
        rmt_tx_channel_config_t channel{};
        channel.gpio_num = static_cast<gpio_num_t>(Pin);
        channel.clk_src = RMT_CLK_SRC_DEFAULT;
        channel.resolution_hz = 10000000;
        channel.mem_block_symbols = SOC_RMT_MEM_WORDS_PER_CHANNEL;
        channel.trans_queue_depth = 1;
        const rmt_copy_encoder_config_t copy{};
        enabled = rmt_new_tx_channel(&channel, &tx) == ESP_OK &&
                  rmt_new_copy_encoder(&copy, &encoder) == ESP_OK && rmt_enable(tx) == ESP_OK;
        return enabled;
    }

    void show(const std::array<uint32_t, Count>& pixels) {
        if (!enabled || !kido_live::persistent_enabled()) return;
        size_t cursor = 0;
        for (uint32_t rgb : pixels) {
            const auto grb = ((rgb & 0x00ff00) << 8) | ((rgb & 0xff0000) >> 8) | (rgb & 0xff);
            for (int bit = 23; bit >= 0; --bit) {
                frame[cursor++] = (grb & (1u << bit))
                    ? rmt_symbol_word_t{.duration0 = 8, .level0 = 1, .duration1 = 5, .level1 = 0}
                    : rmt_symbol_word_t{.duration0 = 4, .level0 = 1, .duration1 = 9, .level1 = 0};
            }
        }
        frame[cursor++] = {.duration0 = 1600, .level0 = 0, .duration1 = 1600, .level1 = 0};
        const rmt_transmit_config_t settings{};
        if (rmt_transmit(tx, encoder, frame.data(), cursor * sizeof(frame[0]), &settings) == ESP_OK) {
            rmt_tx_wait_all_done(tx, -1);
        }
    }
};
