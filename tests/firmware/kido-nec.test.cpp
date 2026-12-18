// Compile with a C++17 compiler, for example:
// xtensa-esp32-elf-g++ -std=c++17 -fsyntax-only tests/firmware/kido-nec.test.cpp
#include <array>
#include "../../firmware/esp32/main/kido_nec.hpp"

namespace {
struct Symbol {
    unsigned duration0, level0, duration1, level1;
};

constexpr auto signal(uint32_t raw) {
    std::array<Symbol, 34> symbols{};
    symbols[0] = {9000, 0, 4500, 1};
    for (unsigned bit = 0; bit < 32; ++bit) {
        symbols[bit + 1] = {560, 0, (raw & (uint32_t{1} << bit)) ? 1690u : 560u, 1};
    }
    symbols[33] = {560, 0, 0, 1};
    return symbols;
}

constexpr auto decode(uint32_t raw) {
    const auto symbols = signal(raw);
    return kido_nec::decode(symbols.data(), symbols.size());
}

// The original 100 us filter became 8000 APB ticks and rmt_receive rejected it on ESP32.
static_assert(80'000'000ULL * kido_nec::glitch_filter_ns / 1'000'000'000 <= 255);
static_assert(kido_nec::resolution_hz == 1'000'000);
static_assert(kido_nec::idle_timeout_ns == 12'000'000);
static_assert(decode(0xBA45FF00).kind == kido_nec::Kind::command && decode(0xBA45FF00).command() == 0x45);
static_assert(decode(0xB946FF00).kind == kido_nec::Kind::command && decode(0xB946FF00).command() == 0x46);
static_assert(decode(0xB847FF00).kind == kido_nec::Kind::command && decode(0xB847FF00).command() == 0x47);
static_assert(!decode(0xBA45FF00).extended() && decode(0xBA45FF00).address() == 0);
static_assert(decode(0xB8471234).kind == kido_nec::Kind::command && decode(0xB8471234).address() == 0x1234);
static_assert(decode(0x0047FF00).kind == kido_nec::Kind::bad_command);

constexpr Symbol repeat[] = {{9000, 0, 2250, 1}, {560, 0, 0, 1}};
constexpr Symbol noise[] = {{9000, 0, 2250, 1}, {100, 0, 0, 1}};
constexpr auto fullFrame = signal(0xB847FF00);
static_assert(kido_nec::decode(repeat, 2).kind == kido_nec::Kind::repeat);
static_assert(kido_nec::decode(noise, 2).kind == kido_nec::Kind::invalid);
static_assert(kido_nec::decode(fullFrame.data(), 32).kind == kido_nec::Kind::invalid);
static_assert(kido_nec::decode(fullFrame.data(), 0).kind == kido_nec::Kind::invalid);
static_assert(kido_nec::decode(fullFrame.data(), kido_nec::capture_symbols + 1).kind == kido_nec::Kind::invalid);
static_assert([] {
    auto malformed = fullFrame;
    malformed[12].duration1 = 1050;
    return kido_nec::decode(malformed.data(), malformed.size()).kind == kido_nec::Kind::invalid;
}());
} // namespace
