#pragma once

#include <array>
#include <cstdio>
#include <string_view>
#include "kido_rgb_strip.hpp"

template<int Pin, bool Serpentine>
class KidoMatrix {
    std::array<uint32_t, 25> pixels{};
    KidoRgbStrip<Pin, 25> strip;
    unsigned intensity = 30;

    unsigned level(uint32_t color, int shift) const { return ((color >> shift) & 255) * intensity / 100; }

    void transmit() {
        std::array<uint32_t, 25> ordered{};
        for (size_t index = 0; index < pixels.size(); ++index) {
            const auto row = index / 5;
            const auto color = pixels[Serpentine && row % 2 ? row * 5 + 4 - index % 5 : index];
            ordered[index] = (level(color, 16) << 16) | (level(color, 8) << 8) | level(color, 0);
        }
        strip.show(ordered);
    }

public:
    bool begin() { return strip.begin(); }

    void set(double x, double y, double color) {
        const auto column = static_cast<int>(fmax(1, fmin(5, x))) - 1;
        const auto row = static_cast<int>(fmax(1, fmin(5, y))) - 1;
        pixels[row * 5 + column] = static_cast<uint32_t>(fmax(0, fmin(0xffffff, color)));
        transmit();
    }
    void fill(double color) {
        pixels.fill(static_cast<uint32_t>(fmax(0, fmin(0xffffff, color))));
        transmit();
    }
    void brightness(double percent) {
        intensity = static_cast<unsigned>(fmax(0, fmin(100, percent)));
        transmit();
    }
    void graph(double value, double total) {
        const auto count = static_cast<int>(fmax(0, fmin(25, value / fmax(1, total) * 25)));
        for (int index = 0; index < 25; ++index) pixels[index] = (4 - index / 5) * 5 + index % 5 < count ? 0x00ff00 : 0;
        transmit();
    }
    void pattern(std::string_view input) {
        constexpr uint32_t colors[] = {0, 0xff0000, 0xff8000, 0xffff00, 0x00ff00, 0x0000ff, 0x4b0082, 0x800080, 0xffffff};
        size_t index = 0;
        pixels.fill(0);
        for (char digit : input) {
            if (digit >= '0' && digit <= '8' && index < pixels.size()) pixels[index++] = colors[digit - '0'];
        }
        transmit();
    }
    void scroll(std::string_view text, uint16_t (*glyph)(char)) {
        pixels.fill(0);
        for (const char letter : text.substr(0, 32)) {
            if (!kido_live::persistent_enabled()) break;
            if ((static_cast<unsigned char>(letter) & 0xc0) == 0x80) continue;
            const auto pattern = glyph(letter);
            for (int column = 0; column < 4; ++column) {
                if (!kido_live::persistent_enabled()) return;
                for (int row = 0; row < 5; ++row) {
                    for (int x = 0; x < 4; ++x) pixels[row * 5 + x] = pixels[row * 5 + x + 1];
                    pixels[row * 5 + 4] = column < 3 && (pattern & (1u << (14 - 3 * row - column))) ? 0xffffff : 0;
                }
                transmit();
                kido_delay(85);
            }
        }
    }
    void scroll_number(double value, uint16_t (*glyph)(char)) {
        char text[32]{};
        std::snprintf(text, sizeof(text), "%.8g", value);
        scroll(text, glyph);
    }
};
