#include "kido_ichi_iot_protocol.hpp"

#include <cassert>

using namespace kido_ichi_iot;
using namespace kido_ichi_iot::protocol;

int main() {
    const auto utc = iso_time("2026-12-21T03:00:30.123Z");
    assert(utc && utc == iso_time("2026-12-21T10:00:30.123+07:00"));
    assert(utc == iso_time("2026-12-20T22:00:30.123-05:00"));
    assert(!iso_time("2026-02-29T03:00:30Z") && !iso_time("2026-12-21T03:00:30"));
    assert(virtual_pin("V0") == 0 && virtual_pin("V255") == 255 && !virtual_pin("V256") && !virtual_pin("V01"));
    assert(command_id("same-123") && !command_id("x/y"));
    assert(matches(7.0, DataType::integer) && !matches(7.5, DataType::integer));
    assert(!matches(9007199254740992.0, DataType::integer));
    assert(flat_payload(R"({"value":"literal \\u0000 { } [ ]"})"));
    assert(!flat_payload(R"({"value":"actual \u0000"})") && !flat_payload(R"({"value":[{"nested":1}]})"));

    const Millis now = *utc;
    Commands commands;
    commands.listen(0, DataType::boolean);
    commands.listen(1, DataType::integer);
    const Command original{"same-123", 0, true, now + 30000};
    commands.accept(original, now);
    commands.accept(original, now);
    assert(!commands.next_ack(now));
    assert(commands.take(0, DataType::boolean, now));
    assert(std::get<bool>(*commands.last(0)));
    commands.accept(original, now);
    assert(!commands.take(0, DataType::boolean, now) && !commands.next_ack(now));
    commands.report(false);
    commands.finish(true);
    const auto ack = commands.next_ack(now);
    assert(ack && ack->result == Result::applied && !std::get<bool>(ack->command.value));
    commands.queued(original.id);
    assert(!commands.next_ack(now));
    commands.resend();
    assert(commands.next_ack(now)->command.value == ack->command.value);
    commands.queued(original.id);
    commands.accept(original, now);
    assert(commands.next_ack(now)->command.value == ack->command.value && !commands.take(0, DataType::boolean, now));
    commands.queued(original.id);

    commands.accept({"wrong-type", 1, 8.1, now + 1000}, now);
    assert(commands.next_ack(now)->result == Result::wrong_pin_or_type);
    commands.queued("wrong-type");
    commands.accept({"no-handler", 2, true, now + 1000}, now);
    assert(commands.next_ack(now)->result == Result::wrong_pin_or_type);
    commands.queued("no-handler");
    commands.accept({"expired", 0, true, now}, now);
    assert(!commands.take(0, DataType::boolean, now) && !commands.next_ack(now));
    commands.accept({"aborted", 0, true, now + 1000}, now);
    assert(commands.take(0, DataType::boolean, now));
    commands.report(1.0);
    commands.finish(true);
    assert(commands.next_ack(now)->result == Result::failed && !std::get<bool>(*commands.last(0)));
    assert(!commands.next_ack(now + 30000));
}
