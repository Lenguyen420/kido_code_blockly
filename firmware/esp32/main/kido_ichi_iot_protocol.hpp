#pragma once

#include <algorithm>
#include <cmath>
#include <deque>
#include <map>
#include <optional>
#include <utility>
#include <variant>

#include "kido_ichi_iot.hpp"

namespace kido_ichi_iot::protocol {

using Value = std::variant<bool, double, std::string>;
using Millis = std::int64_t;
inline constexpr Millis max_command_ttl = 120000;

inline bool matches(const Value& value, DataType type) {
    if (type == DataType::boolean) return std::holds_alternative<bool>(value);
    if (type == DataType::string) {
        const auto* text = std::get_if<std::string>(&value);
        return text && text->size() <= 300 && text->find('\0') == std::string::npos;
    }
    const auto* number = std::get_if<double>(&value);
    return number && std::isfinite(*number) && (type == DataType::floating ||
        (std::trunc(*number) == *number && std::abs(*number) <= 9007199254740991.0));
}

inline std::optional<std::uint8_t> virtual_pin(std::string_view text) {
    if (text.size() < 2 || text.size() > 4 || text.front() != 'V' || (text.size() > 2 && text[1] == '0')) return {};
    unsigned int pin = 0;
    for (const char digit : text.substr(1)) {
        if (digit < '0' || digit > '9') return {};
        pin = pin * 10 + digit - '0';
    }
    if (pin > 255) return {};
    return static_cast<std::uint8_t>(pin);
}

inline bool command_id(std::string_view id) {
    return !id.empty() && id.size() <= 100 && std::all_of(id.begin(), id.end(), [](char c) {
        return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '-' || c == '_';
    });
}

inline bool flat_payload(std::string_view text) {
    bool quoted = false;
    bool object = false;
    for (std::size_t i = 0; i < text.size(); ++i) {
        const char c = text[i];
        if (c == '\0') return false;
        if (quoted && c == '\\') {
            if (text.substr(i, 6) == "\\u0000" || ++i == text.size()) return false;
        } else if (c == '"') quoted = !quoted;
        else if (!quoted && c == '{') {
            if (object) return false;
            object = true;
        } else if (!quoted && (c == '[' || c == ']')) return false;
    }
    return object && !quoted;
}

inline std::optional<Millis> iso_time(std::string_view text) {
    if (text.size() < 20 || text.size() > 40 || text[4] != '-' || text[7] != '-' || text[10] != 'T' || text[13] != ':' || text[16] != ':') return {};
    const auto decimal = [&](std::size_t pos, std::size_t count) {
        int result = 0;
        for (const char digit : text.substr(pos, count)) {
            if (digit < '0' || digit > '9') return -1;
            result = result * 10 + digit - '0';
        }
        return result;
    };
    const int year = decimal(0, 4), month = decimal(5, 2), day = decimal(8, 2);
    const int hour = decimal(11, 2), minute = decimal(14, 2), second = decimal(17, 2);
    if (year < 1970 || month < 1 || month > 12 || day < 1 || hour < 0 || hour > 23 || minute < 0 || minute > 59 || second < 0 || second > 59) return {};
    const auto leap = [](int year) { return year % 4 == 0 && (year % 100 != 0 || year % 400 == 0); };
    const int days_in_month[] = {31, leap(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31};
    if (day > days_in_month[month - 1]) return {};
    const auto leap_days = [](int year) { return year / 4 - year / 100 + year / 400; };
    Millis days = (year - 1970) * 365 + leap_days(year - 1) - leap_days(1969) + day - 1;
    for (int m = 1; m < month; ++m) days += days_in_month[m - 1];
    std::size_t pos = 19;
    int fraction = 0;
    if (text[pos] == '.') {
        const auto start = ++pos;
        for (; pos < text.size() && text[pos] >= '0' && text[pos] <= '9'; ++pos) {
            if (pos - start < 3) fraction += (text[pos] - '0') * (pos == start ? 100 : pos == start + 1 ? 10 : 1);
        }
        if (pos == start) return {};
    }
    int offset = 0;
    if (pos + 1 != text.size() || text[pos] != 'Z') {
        if (pos + 6 != text.size() || (text[pos] != '+' && text[pos] != '-') || text[pos + 3] != ':') return {};
        const auto hours = decimal(pos + 1, 2), minutes = decimal(pos + 4, 2);
        if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return {};
        offset = (hours * 60 + minutes) * (text[pos] == '+' ? 1 : -1);
    }
    return (((days * 24 + hour) * 60 + minute - offset) * 60 + second) * 1000 + fraction;
}

struct Command {
    std::string id;
    std::uint8_t pin;
    Value value;
    Millis expiry;
};

enum class Result { pending, active, applied, wrong_pin_or_type, failed };
struct Record {
    Command command;
    Result result;
    bool needs_ack;
};

// Owned by the Runtime under one mutex. Live entries are never evicted to make room for a duplicate.
class Commands {
    std::map<std::uint8_t, DataType> listeners;
    std::map<std::uint8_t, Value> latest;
    std::deque<Record> records;
    std::optional<Command> active;
    std::optional<Value> applied;
    bool invalid_report = false;

    auto find(std::string_view id) {
        return std::find_if(records.begin(), records.end(), [&](const auto& item) { return item.command.id == id; });
    }
    void prune(Millis now) {
        records.erase(std::remove_if(records.begin(), records.end(), [&](const auto& item) {
            return item.result != Result::active && item.command.expiry <= now;
        }), records.end());
    }

public:
    void listen(std::uint8_t pin, DataType type) { listeners.insert_or_assign(pin, type); }
    bool executing() const { return active.has_value(); }

    void accept(Command command, Millis now) {
        if (command.expiry <= now || command.expiry - now > max_command_ttl + 5000) return;
        prune(now);
        const auto previous = find(command.id);
        if (previous != records.end()) {
            if (previous->result != Result::pending && previous->result != Result::active) previous->needs_ack = true;
            return;
        }
        if (records.size() >= 96) return;
        const auto type = listeners.find(command.pin);
        const bool valid = type != listeners.end() && matches(command.value, type->second);
        records.push_back({std::move(command), valid ? Result::pending : Result::wrong_pin_or_type, !valid});
    }

    bool take(std::uint8_t pin, DataType type, Millis now) {
        if (active) return false;
        prune(now);
        const auto entry = std::find_if(records.begin(), records.end(), [&](const auto& item) {
            return item.result == Result::pending && item.command.pin == pin && matches(item.command.value, type);
        });
        if (entry == records.end()) return false;
        entry->result = Result::active;
        active = entry->command;
        return true;
    }

    void report(Value value) {
        if (!active) return;
        const auto type = listeners.find(active->pin);
        invalid_report = type == listeners.end() || !matches(value, type->second);
        if (!invalid_report) applied = std::move(value);
    }

    void finish(bool success) {
        if (!active) return;
        auto entry = find(active->id);
        success = success && !invalid_report;
        if (success) {
            if (applied) entry->command.value = std::move(*applied);
            latest.insert_or_assign(entry->command.pin, entry->command.value);
        }
        entry->result = success ? Result::applied : Result::failed;
        entry->needs_ack = true;
        applied.reset();
        active.reset();
        invalid_report = false;
    }

    // Active text is stored separately from the queue so received messages cannot invalidate a view.
    const Value* last(std::uint8_t pin) {
        if (active && active->pin == pin) return &active->value;
        const auto value = latest.find(pin);
        return value != latest.end() ? &value->second : nullptr;
    }

    std::optional<Record> next_ack(Millis now) {
        prune(now);
        for (const auto& record : records) if (record.needs_ack) return record;
        return {};
    }

    void queued(std::string_view id) {
        const auto entry = find(id);
        if (entry != records.end()) entry->needs_ack = false;
    }

    void resend() {
        for (auto& entry : records) {
            if (entry.result != Result::pending && entry.result != Result::active) entry.needs_ack = true;
        }
    }
};

}
