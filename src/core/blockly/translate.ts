import { ProgramError, roverDirections, validateProgram } from "@/core/ir/program";
import type { Expr, KitBlock, Program, Statement } from "@/core/ir/program";
import { roverRemoteCodes } from "@/core/extensions/rover/remote";
import { yolobitKitBlocks } from "@/core/extensions/yolobit-kits";
import type { JsonObject, JsonValue } from "@/types/studio";
import { standardIfElseCount } from "./workspace-schema";

const arithmetic = { ADD: "ADD", MINUS: "SUB", MULTIPLY: "MUL", DIVIDE: "DIV", POWER: "POWER" } as const;

function object(value: JsonValue | undefined): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}
function branch(block: JsonObject, name: string) {
  const connection = object(object(block.inputs)?.[name]);
  return object(connection?.block) ?? object(connection?.shadow);
}
const number = (value: number): Expr => ({ kind: "number", value });
const blockId = (block: JsonObject) => typeof block.id === "string" ? block.id : undefined;
const field = (block: JsonObject, key: string) => object(block.fields)?.[key];
function roverIndex(block: JsonObject, name: string, fallback: string) {
  const value = field(block, name);
  const index = value === undefined ? fallback : value;
  if (typeof index !== "string" || !/^\d$/.test(index)) throw new ProgramError("Chỉ số cổng Rover không hợp lệ.", blockId(block));
  return Number(index);
}
function roverNumber(block: JsonObject, name: string, fallback: number) {
  const value = field(block, name) ?? fallback;
  if (typeof value !== "number" || !Number.isFinite(value)) throw new ProgramError("Giá trị Rover phải là số.", blockId(block));
  return value;
}
function roverColor(block: JsonObject, name: string, fallback: string) {
  const color = field(block, name) ?? fallback;
  if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) throw new ProgramError("Màu LED Rover cần có dạng #RRGGBB.", blockId(block));
  return color;
}
function remoteCode(block: JsonObject) {
  const button = field(block, "BUTTON") ?? "A";
  if (typeof button !== "string" || !Object.hasOwn(roverRemoteCodes, button)) throw new ProgramError("Nút hồng ngoại không hợp lệ.", blockId(block));
  return roverRemoteCodes[button as keyof typeof roverRemoteCodes];
}
const outputPin = (block: JsonObject) => Number(field(block, "PIN") ?? 2);
const isDisabled = (block: JsonObject) => block.enabled === false || Array.isArray(block.disabledReasons) && block.disabledReasons.length > 0;

function kitBlock(block: JsonObject, definition: NonNullable<ReturnType<typeof yolobitKitBlocks.get>>, depth: number): KitBlock {
  const fields: KitBlock["fields"] = {};
  const values: KitBlock["values"] = {};
  for (const arg of definition.args0) {
    const stored = field(block, arg.name);
    if (arg.type === "field_dropdown" && "options" in arg && arg.options) {
      const selected = stored ?? arg.options[0][1];
      if (typeof selected !== "string" || !arg.options.some((option) => option[1] === selected)) {
        throw new ProgramError("Tùy chọn thư viện không hợp lệ.", blockId(block));
      }
      fields[arg.name] = selected;
    } else if (arg.type === "kido_field_rover_color") {
      fields[arg.name] = roverColor(block, arg.name, "#ff0000");
    } else if (arg.type === "input_value") {
      const input = branch(block, arg.name);
      values[arg.name] = input ? expression(input, depth + 1) : number(0);
    }
  }
  return { type: definition.type, fields, values };
}

function expression(block: JsonObject, depth: number): Expr {
  const id = blockId(block);
  if (depth > 35) throw new ProgramError("Biểu thức lồng quá sâu.", id);
  const get = (name: string, fallback: Expr = number(0)) => {
    const value = branch(block, name);
    return value ? expression(value, depth + 1) : fallback;
  };
  const off: Expr = { kind: "boolean", value: false };
  switch (block.type) {
    case "kido_abs": return { kind: "abs", operand: get("A"), blockId: id };
    case "logic_negate": return { kind: "not", operand: get("BOOL", off), blockId: id };
    case "kido_not": return { kind: "not", operand: get("A", off), blockId: id };
    case "kido_minmax": return { kind: "minmax", op: field(block, "OP") === "MAX" ? "MAX" : "MIN", left: get("A"), right: get("B"), blockId: id };
    case "logic_operation": case "kido_logic": return { kind: "logic", op: field(block, "OP") === "OR" ? "OR" : "AND", left: get("A", off), right: get("B", off), blockId: id };
    case "math_number": return { kind: "number", value: Number(field(block, "NUM") ?? 0), blockId: id };
    case "logic_boolean": return { kind: "boolean", value: field(block, "BOOL") !== "FALSE", blockId: id };
    case "text": return { kind: "text", value: String(field(block, "TEXT") ?? ""), blockId: id };
    case "kido_ble_message": return { kind: "bleMessage", blockId: id };
    case "kido_ble_connected": return { kind: "bleConnected", blockId: id };
    case "math_arithmetic": {
      const op = String(field(block, "OP") ?? "ADD");
      if (!Object.hasOwn(arithmetic, op)) throw new ProgramError("Phép tính Blockly chưa được hỗ trợ.", id);
      return { kind: "math", op: arithmetic[op as keyof typeof arithmetic], left: get("A"), right: get("B"), blockId: id };
    }
    case "kido_number": return { kind: "number", value: Number(field(block, "VALUE") ?? 0), blockId: id };
    case "kido_boolean": return { kind: "boolean", value: field(block, "VALUE") !== "FALSE", blockId: id };
    case "kido_text": return { kind: "text", value: String(field(block, "VALUE") ?? ""), blockId: id };
    case "kido_variable": return { kind: "variable", name: String(field(block, "NAME") ?? "v1"), blockId: id };
    case "kido_rover_distance": return { kind: "roverDistance", blockId: id };
    case "kido_rover_line": return { kind: "roverLine", index: roverIndex(block, "INDEX", "1"), blockId: id };
    case "kido_rover_line_value": return { kind: "roverLineValue", index: roverIndex(block, "INDEX", "1"), blockId: id };
    case "kido_rover_ir_button": return { kind: "number", value: remoteCode(block), blockId: id };
    case "kido_rover_ir_received": return { kind: "roverIrReceived", code: remoteCode(block), blockId: id };
    case "kido_rover_line_pattern": {
      const [s1, s2, s3, s4] = [1, 2, 3, 4].map((index) => roverIndex(block, "S" + index, "1"));
      return { kind: "roverLinePattern", pattern: [s1, s2, s3, s4], blockId: id };
    }
    case "kido_rover_distance_check": {
      const { OP: op = "LT", CM: cm = 10 } = object(block.fields) ?? {};
      if ((op !== "LT" && op !== "GT" && op !== "EQ") || typeof cm !== "number" || !Number.isFinite(cm) || cm < 0 || cm > 400) {
        throw new ProgramError("Chọn phép so sánh và khoảng cách từ 0 đến 400 cm.", id);
      }
      return { kind: "compare", op, left: { kind: "roverDistance", blockId: id }, right: number(cm), blockId: id };
    }
    case "kido_sensor": return { kind: "light", blockId: id };
    case "kido_adc_read": return { kind: "adc", pin: outputPin(block), blockId: id };
    case "kido_gpio_read": return { kind: "read", pin: outputPin(block), blockId: id };
    case "kido_math": return { kind: "math", op: String(field(block, "OP") ?? "ADD"), left: get("A"), right: get("B"), blockId: id };
    case "logic_compare": case "kido_compare": return { kind: "compare", op: String(field(block, "OP") ?? (block.type === "logic_compare" ? "EQ" : "LT")), left: get("A"), right: get("B"), blockId: id };
    default: {
      const kit = yolobitKitBlocks.get(String(block.type));
      if (kit && "output" in kit) return { ...kitBlock(block, kit, depth), kind: "kitExpression", output: kit.output === "Boolean" ? "boolean" : "number", blockId: id };
      throw new ProgramError("Biểu thức chưa được hỗ trợ: " + String(block.type), id);
    }
  }
}

function statements(first: JsonObject | undefined, depth: number): Statement[] {
  if (depth > 30) throw new ProgramError("Các khối lồng quá sâu.", first && blockId(first));
  const result: Statement[] = [];
  let current = first;
  let inspected = 0;
  while (current) {
    const block = current;
    current = object(object(block.next)?.block);
    if (++inspected > 500) throw new ProgramError("Có quá nhiều khối trong một chuỗi.", blockId(block));
    if (isDisabled(block)) continue;
    const id = blockId(block);
    const get = (key: string, fallback: Expr) => {
      const value = branch(block, key);
      return value ? expression(value, 0) : fallback;
    };
    const body = (key: string) => statements(branch(block, key), depth + 1);
    switch (block.type) {
      case "kido_rover_forward": case "kido_rover_timed":
      case "kido_rover_move": case "kido_rover_move_timed":
      case "kido_rover_backward": case "kido_rover_left": case "kido_rover_right": {
        const directions = { kido_rover_backward: "backward", kido_rover_left: "turn_left", kido_rover_right: "turn_right" } as const;
        const selected = block.type === "kido_rover_move" || block.type === "kido_rover_move_timed"
          ? field(block, "DIRECTION") ?? "forward"
          : block.type === "kido_rover_forward" || block.type === "kido_rover_timed" ? "forward" : directions[block.type];
        const direction = roverDirections.find((item) => item === selected);
        if (!direction) throw new ProgramError("Hướng di chuyển Rover không hợp lệ.", id);
        const { SPEED: speed = 30, SECONDS: seconds = 1 } = object(block.fields) ?? {};
        if (typeof speed !== "number") throw new ProgramError("Tốc độ Rover phải là số.", id);
        let ms: number | undefined;
        if (block.type === "kido_rover_timed" || block.type === "kido_rover_move_timed") {
          if (typeof seconds !== "number" || !Number.isFinite(seconds) || seconds < 0.001 || seconds > 60) {
            throw new ProgramError("Thời gian Rover phải trong khoảng 0,001–60 giây.", id);
          }
          ms = Math.round(seconds * 1000);
        }
        result.push({ kind: "roverMove", direction, speed, ms, blockId: id });
        break;
      }
      case "kido_rover_servo": {
        const { ANGLE: angle = 90 } = object(block.fields) ?? {};
        if (typeof angle !== "number") throw new ProgramError("Góc servo Rover phải là số.", id);
        result.push({ kind: "roverServo", port: roverIndex(block, "PORT", "1"), angle, blockId: id });
        break;
      }
      case "kido_rover_servo360":
        result.push({ kind: "roverServo360", port: roverIndex(block, "PORT", "1"), speed: roverNumber(block, "SPEED", 0), blockId: id });
        break;
      case "kido_rover_speed_ratio": case "kido_rover_save_ratio":
        result.push({ kind: "roverSpeedRatio", left: roverNumber(block, "LEFT", 1), right: roverNumber(block, "RIGHT", 1),
          save: block.type === "kido_rover_save_ratio", blockId: id });
        break;
      case "kido_rover_ir_clear": result.push({ kind: "roverIrClear", blockId: id }); break;
      case "kido_rover_wheels": {
        const { LEFT: left = 30, RIGHT: right = 30 } = object(block.fields) ?? {};
        if (typeof left !== "number" || typeof right !== "number") throw new ProgramError("Tốc độ bánh xe phải là số.", id);
        result.push({ kind: "roverWheels", left, right, blockId: id });
        break;
      }
      case "kido_rover_white_led":
        result.push({ kind: "roverWhiteLed", index: roverIndex(block, "INDEX", "0"), state: roverIndex(block, "STATE", "1"), blockId: id });
        break;
      case "kido_rover_rgb": case "kido_rover_rgb_all": {
        const index = block.type === "kido_rover_rgb_all" ? 0 : roverIndex(block, "INDEX", "0");
        result.push({ kind: "roverRgb", index, color: roverColor(block, "COLOR", "#33CCFF"), blockId: id });
        break;
      }
      case "kido_rover_rgb_array":
        for (let index = 1; index <= 6; index++) {
          result.push({ kind: "roverRgb", index, color: roverColor(block, "COLOR" + index, "#000000"), blockId: id });
        }
        break;
      case "kido_rover_stop": result.push({ kind: "roverStop", blockId: id }); break;
      case "kido_rover_delay": {
        const { MS: ms = 1000 } = object(block.fields) ?? {};
        if (typeof ms !== "number") throw new ProgramError("Thời gian chờ Rover phải là số.", id);
        result.push({ kind: "delay", value: number(ms), blockId: id });
        break;
      }
      case "kido_wait_seconds":
        result.push({ kind: "delay", value: { kind: "math", op: "MUL", left: get("SECONDS", number(1)), right: number(1000) }, blockId: id });
        break;
      case "kido_delay": result.push({ kind: "delay", value: get("MS", number(500)), blockId: id }); break;
      case "kido_log": result.push({ kind: "log", value: get("VALUE", { kind: "text", value: "" }), blockId: id }); break;
      case "kido_gpio_mode": result.push({ kind: "mode", pin: outputPin(block), mode: field(block, "MODE") === "INPUT" ? "INPUT" : "OUTPUT", blockId: id }); break;
      case "kido_gpio_write": result.push({ kind: "write", pin: outputPin(block), value: get("VALUE", { kind: "boolean", value: true }), blockId: id }); break;
      case "kido_led_toggle":
        result.push({ kind: "mode", pin: 2, mode: "OUTPUT", blockId: id });
        result.push({ kind: "write", pin: 2, value: { kind: "not", operand: { kind: "read", pin: 2 } }, blockId: id });
        break;
      case "kido_led": result.push({ kind: "write", pin: 2, value: get("VALUE", { kind: "boolean", value: true }), blockId: id }); break;
      case "kido_pwm": case "kido_servo":
        result.push({ kind: block.type === "kido_pwm" ? "pwm" : "servo", pin: outputPin(block), value: get("VALUE", number(0)), blockId: id }); break;
      case "kido_motor": result.push({ kind: "motor", pin: outputPin(block), reversePin: Number(field(block, "REVERSE") ?? 4), value: get("VALUE", number(0)), blockId: id }); break;
      case "kido_wifi": result.push({ kind: "wifi", blockId: id }); break;
      case "kido_ble_start": result.push({ kind: "bleStart", blockId: id }); break;
      case "kido_ble_send": result.push({ kind: "bleSend", value: get("TEXT", { kind: "text", value: "" }), blockId: id }); break;
      case "kido_ble_receive": result.push({ kind: "bleReceive", body: body("BODY"), blockId: id }); break;
      case "kido_publish": result.push({ kind: "publish", channel: String(field(block, "CHANNEL") ?? "V1"), value: get("VALUE", number(0)), blockId: id }); break;
      case "kido_change": {
        const name = String(field(block, "NAME") ?? "v1");
        result.push({ kind: "set", name, value: {
          kind: "math", op: "ADD", left: { kind: "variable", name }, right: get("VALUE", number(1)),
        }, blockId: id });
        break;
      }
      case "kido_set": result.push({ kind: "set", name: String(field(block, "NAME") ?? "v1"), value: get("VALUE", number(0)), blockId: id }); break;
      case "controls_repeat_ext":
        result.push({ kind: "repeat", value: get("TIMES", number(0)), body: body("DO"), blockId: id });
        break;
      case "controls_if": {
        const count = standardIfElseCount(block.extraState);
        if (count === undefined) throw new ProgramError("Cấu hình khối điều kiện Blockly không hợp lệ.", id);
        let otherwise = body("ELSE");
        for (let index = count; index >= 0; index--) {
          otherwise = [{ kind: "if", test: get("IF" + index, { kind: "boolean", value: false }),
            then: body("DO" + index), otherwise, blockId: id }];
        }
        result.push(...otherwise);
        break;
      }
      case "kido_repeat": result.push({ kind: "repeat", value: get("COUNT", number(3)), body: body("BODY"), blockId: id }); break;
      case "kido_if": result.push({ kind: "if", test: get("TEST", { kind: "boolean", value: true }), then: body("THEN"), otherwise: body("ELSE"), blockId: id }); break;
      default: {
        const kit = yolobitKitBlocks.get(String(block.type));
        if (!kit || !("previousStatement" in kit)) throw new ProgramError("Khối chưa được hỗ trợ: " + String(block.type), id);
        result.push({ ...kitBlock(block, kit, 0), kind: "kitStatement", blockId: id });
      }
    }
  }
  return result;
}

export function workspaceToProgram(workspace: JsonObject, rover = false) {
  const root = object(workspace.blocks)?.blocks;
  if (root !== undefined && !Array.isArray(root)) throw new ProgramError("Workspace Blockly không hợp lệ.");
  const startup: Statement[] = [];
  const forever: Statement[] = [];
  const events: NonNullable<Program["events"]> = [];
  for (const value of root ?? []) {
    const block = object(value);
    if (!block || isDisabled(block)) continue;
    if (block.type === "kido_start") startup.push(...statements(branch(block, "BODY"), 0));
    else if (block.type === "kido_forever") forever.push(...statements(branch(block, "BODY"), 0));
    else if (block.type === "kido_rover_ir_event" && rover) {
      events.push({ variable: String(field(block, "VARIABLE") ?? "v1"), body: statements(branch(block, "BODY"), 0), blockId: blockId(block) });
    } else if (rover && yolobitKitBlocks.has(String(block.type))) {
      const definition = yolobitKitBlocks.get(String(block.type))!;
      if (!definition.args0.some((arg) => arg.type === "input_statement")) throw new ProgramError("Hãy gắn khối vào “khi bắt đầu” hoặc “lặp mãi”.", blockId(block));
      const { type, fields } = kitBlock(block, definition, 0);
      events.push({ variable: fields.VARIABLE, kit: { type, fields }, body: statements(branch(block, "BODY"), 0), blockId: blockId(block) });
    } else if (rover || block.type === "kido_rover_ir_event") {
      throw new ProgramError(rover ? "Hãy gắn khối Rover vào “khi bắt đầu”, “lặp mãi” hoặc sự kiện hồng ngoại." : "Khối hồng ngoại Rover cần dự án Yolo:Bit Rover.", blockId(block));
    }
  }
  return validateProgram({ version: 1, startup, forever, ...(events.length ? { events } : {}) });
}
