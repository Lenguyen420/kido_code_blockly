#pragma once

#include <cstddef>
#include <cstdint>

namespace kido_nec {
constexpr uint32_t resolution_hz = 1'000'000;
// ESP32 clocks its 8-bit RX filter from APB (80 MHz), independent of the symbol resolution.
constexpr uint32_t glitch_filter_ns = 1'000;
constexpr uint32_t idle_timeout_ns = 12'000'000;
constexpr size_t capture_symbols = 128;

enum class Kind { invalid, bad_command, repeat, command };

struct Frame {
    Kind kind = Kind::invalid;
    uint32_t raw = 0;

    constexpr uint8_t command() const { return static_cast<uint8_t>(raw >> 16); }
    constexpr bool extended() const { return static_cast<uint8_t>(raw ^ (raw >> 8)) != 0xff; }
    constexpr uint16_t address() const {
        return extended() ? static_cast<uint16_t>(raw) : static_cast<uint8_t>(raw);
    }
};

// Symbol has the two level/duration pairs supplied by RMT. At 1 MHz each tick is one microsecond.
template<class Symbol>
constexpr Frame decode(const Symbol* symbols, size_t count) {
    if (!symbols || count == 0 || count > capture_symbols) return {};

    const auto pulse = [=](size_t index, bool high, unsigned min_us, unsigned max_us) {
        if (index / 2 >= count) return false;
        const auto& symbol = symbols[index / 2];
        const bool second = index % 2;
        const auto duration = second ? symbol.duration1 : symbol.duration0;
        const bool level = second ? symbol.level1 : symbol.level0;
        return level == high && duration >= min_us && duration <= max_us;
    };
    if (!pulse(0, false, 8'000, 10'000)) return {};
    if (count == 2 && pulse(1, true, 1'800, 2'800) && pulse(2, false, 350, 800)) return {Kind::repeat};
    if (!pulse(1, true, 3'800, 5'000)) return {};

    uint32_t raw = 0;
    for (unsigned bit = 0; bit < 32; ++bit) {
        const auto mark = 2 + 2 * bit;
        if (!pulse(mark, false, 350, 800)) return {};
        if (pulse(mark + 1, true, 1'300, 1'900)) raw |= uint32_t{1} << bit;
        else if (!pulse(mark + 1, true, 350, 800)) return {};
    }
    const auto inverse = static_cast<uint8_t>(raw >> 24);
    const auto command = static_cast<uint8_t>(raw >> 16);
    return {(command ^ inverse) == 0xff ? Kind::command : Kind::bad_command, raw};
}
} // namespace kido_nec
