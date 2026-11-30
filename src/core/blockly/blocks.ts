import * as Blockly from "blockly";
import * as vi from "blockly/msg/vi";
import { roverBlocks, roverLightBlocks, roverMovementBlocks, roverSensorBlocks, roverServoBlocks } from "@/core/extensions/rover/blocks";
import type { BlockGroup } from "./theme";
import { extensionGroups, supportsExtension, type ExtensionId } from "@/core/extensions/catalog";

const pin = { type: "field_number", name: "PIN", value: 2, min: 0, max: 48, precision: 1 };
const value = (name: string, check?: string) => ({ type: "input_value", name, check });
const body = (name: string) => ({ type: "input_statement", name });
const options = (name: string, items: [string, string][]) => ({ type: "field_dropdown", name, options: items });
const variable = options("NAME", ["v1", "v2", "v3", "v4", "v5"].map((name) => [name, name]));
const statement = (type: string, message0: string, args0: object[], style: BlockGroup) =>
  ({ type, message0, args0, style, previousStatement: null, nextStatement: null, inputsInline: true });
const expression = (type: string, message0: string, args0: object[], output: string, style: BlockGroup) =>
  ({ type, message0, args0, output, style, inputsInline: true });

let initialized = false;
export function registerBlocks() {
  if (initialized) return;
  Blockly.setLocale(Object.fromEntries(Object.entries(vi).filter((entry): entry is [string, string] => typeof entry[1] === "string")));
  Blockly.common.defineBlocksWithJsonArray([
    ...roverBlocks, ...roverMovementBlocks, ...roverServoBlocks, ...roverLightBlocks, ...roverSensorBlocks,
    { type: "kido_start", message0: "khi bắt đầu %1", args0: [body("BODY")], style: "program" },
    { type: "kido_forever", message0: "lặp mãi %1", args0: [body("BODY")], style: "loops" },
    statement("kido_delay", "chờ %1 ms", [value("MS", "Number")], "program"),
    statement("kido_wait_seconds", "chờ %1 giây", [value("SECONDS", "Number")], "program"),
    statement("kido_log", "ghi nhật ký %1", [value("VALUE")], "text"),
    { ...statement("kido_repeat", "lặp %1 lần %2", [value("COUNT", "Number"), body("BODY")], "loops"), inputsInline: false },
    { ...statement("kido_if", "nếu %1 %2 nếu không %3", [value("TEST", "Boolean"), body("THEN"), body("ELSE")], "logic"), inputsInline: false },
    statement("kido_set", "đặt %1 thành %2", [variable, value("VALUE", "Number")], "variables"),
    statement("kido_change", "tăng %1 thêm %2", [variable, value("VALUE", "Number")], "variables"),
    expression("kido_variable", "giá trị %1", [variable], "Number", "variables"),
    expression("kido_number", "%1", [{ type: "field_number", name: "VALUE", value: 0 }], "Number", "math"),
    expression("kido_boolean", "%1", [options("VALUE", [["bật / đúng", "TRUE"], ["tắt / sai", "FALSE"]])], "Boolean", "logic"),
    expression("kido_text", "văn bản %1", [{ type: "field_input", name: "VALUE", text: "Xin chào" }], "String", "text"),
    expression("kido_math", "%1 %2 %3", [value("A", "Number"), options("OP", [["+", "ADD"], ["−", "SUB"], ["×", "MUL"], ["÷", "DIV"]]), value("B", "Number")], "Number", "math"),
    expression("kido_abs", "trị tuyệt đối của %1", [value("A", "Number")], "Number", "math"),
    expression("kido_minmax", "giá trị %1 trong %2 và %3", [options("OP", [["nhỏ nhất", "MIN"], ["lớn nhất", "MAX"]]), value("A", "Number"), value("B", "Number")], "Number", "math"),
    expression("kido_logic", "%1 %2 %3", [value("A", "Boolean"), options("OP", [["và", "AND"], ["hoặc", "OR"]]), value("B", "Boolean")], "Boolean", "logic"),
    expression("kido_not", "phủ định %1", [value("A", "Boolean")], "Boolean", "logic"),
    expression("kido_compare", "%1 %2 %3", [value("A", "Number"), options("OP", [["<", "LT"], ["≤", "LE"], ["=", "EQ"], ["≥", "GE"], [">", "GT"], ["≠", "NE"]]), value("B", "Number")], "Boolean", "logic"),
    statement("kido_gpio_mode", "chọn GPIO %1 làm %2", [pin, options("MODE", [["đầu ra", "OUTPUT"], ["đầu vào", "INPUT"]])], "gpio"),
    statement("kido_gpio_write", "ghi GPIO %1 giá trị %2", [pin, value("VALUE", "Boolean")], "gpio"),
    expression("kido_gpio_read", "đọc GPIO %1", [pin], "Boolean", "gpio"),
    statement("kido_led", "đặt LED ngoài %1", [value("VALUE", "Boolean")], "gpio"),
    statement("kido_led_toggle", "đảo trạng thái LED ngoài", [], "gpio"),
    expression("kido_sensor", "ánh sáng ảo (%)", [], "Number", "input"),
    statement("kido_pwm", "PWM GPIO %1 mức %2 (%)", [pin, value("VALUE", "Number")], "signals"),
    statement("kido_servo", "servo GPIO %1 góc %2", [pin, value("VALUE", "Number")], "signals"),
    statement("kido_motor", "động cơ GPIO %1 và GPIO %2 tốc độ %3 (%)", [pin, { ...pin, name: "REVERSE", value: 4 }, value("VALUE", "Number")], "drive"),
    statement("kido_wifi", "bật Wi-Fi mẫu", [], "network"),
    statement("kido_publish", "gửi IoT mẫu tới %1 giá trị %2", [{ type: "field_input", name: "CHANNEL", text: "V1" }, value("VALUE")], "network"),
  ]);
  initialized = true;
}

const shadow = (type: string, value: string | number) => ({ shadow: { type, fields: { VALUE: value } } });
export function toolbox(extensions: ExtensionId[], rover = false): Blockly.utils.toolbox.ToolboxDefinition {
  const block = (type: string, inputs?: object) => ({ kind: "block", type, inputs });
  const numeric = (n: number) => shadow("kido_number", n);
  const truth = () => shadow("kido_boolean", "TRUE");
  const category = (name: string, categorystyle: BlockGroup, contents: ReturnType<typeof block>[]) => ({ kind: "category", name, categorystyle, contents });
  const log = block("kido_log", { VALUE: shadow("kido_text", "Xin chào") });
  const repeat = block("kido_repeat", { COUNT: numeric(3) });
  const defaults: Record<string, ReturnType<typeof block>> = {
    kido_log: log,
    kido_repeat: repeat,
    kido_if: block("kido_if", { TEST: truth() }),
    kido_compare: block("kido_compare", { A: numeric(0), B: numeric(0) }),
    kido_pwm: block("kido_pwm", { VALUE: numeric(50) }),
    kido_servo: block("kido_servo", { VALUE: numeric(90) }),
    kido_motor: block("kido_motor", { VALUE: numeric(30) }),
    kido_publish: block("kido_publish", { VALUE: numeric(50) }),
    kido_abs: block("kido_abs", { A: numeric(-5) }),
    kido_minmax: block("kido_minmax", { A: numeric(5), B: numeric(10) }),
    kido_logic: block("kido_logic", { A: truth(), B: shadow("kido_boolean", "FALSE") }),
    kido_not: block("kido_not", { A: truth() }),
  };
  const extra = extensions.filter((id) => supportsExtension(id, rover)).map((id) => {
    const { label, style, blocks } = extensionGroups[id];
    return category(label, style, blocks.map((type) => defaults[type] ?? block(type)));
  });
  if (rover) return { kind: "categoryToolbox", contents: [
    category("Chương trình", "program", [block("kido_start")]),
    category("Rover", "drive", roverBlocks.map(({ type }) => block(type))),
    ...extra,
  ] };
  return { kind: "categoryToolbox", contents: [
    category("Chương trình", "program", [block("kido_start"), block("kido_delay", { MS: numeric(500) }), block("kido_wait_seconds", { SECONDS: numeric(1) })]),
    category("Vòng lặp", "loops", [block("kido_forever"), repeat]),
    category("Logic", "logic", [block("kido_if", { TEST: truth() }), block("kido_boolean"), block("kido_compare", { A: numeric(0), B: numeric(0) })]),
    category("Tính toán", "math", [block("kido_number"), block("kido_math", { A: numeric(0), B: numeric(1) })]),
    category("Văn bản", "text", [block("kido_text"), log]),
    category("Biến", "variables", [block("kido_set", { VALUE: numeric(0) }), block("kido_change", { VALUE: numeric(1) }), block("kido_variable")]),
    category("Đầu vào", "input", [block("kido_sensor")]),
    category("GPIO và LED", "gpio", [block("kido_gpio_mode"), block("kido_gpio_write", { VALUE: truth() }), block("kido_gpio_read"), block("kido_led", { VALUE: truth() }), block("kido_led_toggle")]),
    ...extra,
  ] };
}
