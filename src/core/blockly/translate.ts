import { deviceTriggers, ProgramError, roverDirections, validateProgram, type DeviceTrigger } from "@/core/ir/program";
import type { Expr, IchiPin, KitBlock, Program, Statement } from "@/core/ir/program";
import { isVirtualPin } from "@/core/iot/virtual-pins";
import { roverRemoteCodes } from "@/core/extensions/rover/remote";
import { yolobitKitBlocks } from "@/core/extensions/yolobit-kits";
import type { JsonObject, JsonValue } from "@/types/studio";
import { listItemCount, standardIfElseCount } from "./workspace-schema";
import { patternCells, peripheralBlockSpecs } from "./peripheral-blocks";
import { musicNote, peripheralCommands, peripheralReads } from "@/core/ir/peripherals";
import { ichiDataTypes, ichiIoTBlocks, ichiIoTBlockTypes, ichiPinSupports, type IchiBlockStream, type IchiPinUse } from "./ichi-iot-fields";

const arithmetic = { ADD: "ADD", MINUS: "SUB", MULTIPLY: "MUL", DIVIDE: "DIV", POWER: "POWER" } as const;
const stockComparison = new Map([["NEQ", "NE"], ["LTE", "LE"], ["GTE", "GE"]]);

function object(value: JsonValue | undefined): JsonObject | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value : undefined;
}
export function branch(block: JsonObject, name: string) {
  const connection = object(object(block.inputs)?.[name]);
  return object(connection?.block) ?? object(connection?.shadow);
}
const number = (value: number): Expr => ({ kind: "number", value });
const blockId = (block: JsonObject) => typeof block.id === "string" ? block.id : undefined;
export const field = (block: JsonObject, key: string) => object(block.fields)?.[key];
type IchiContext = { streams: readonly IchiBlockStream[] };

function requireIchiFirmware(block: JsonObject, context: IchiContext | undefined) {
  if (!context) throw new ProgramError("Khối ICHI IOT cần sinh mã firmware ESP32.", blockId(block));
  return context;
}

function ichiPin(block: JsonObject, usage: IchiPinUse, context: IchiContext | undefined): IchiPin {
  const { streams } = requireIchiFirmware(block, context);
  const pin = field(block, "PIN");
  if (typeof pin !== "string" || !isVirtualPin(pin)) throw new ProgramError("Chọn Virtual Pin từ V0 đến V255.", blockId(block));
  const dataType = ichiDataTypes.find((type) => type === field(block, "DATA_TYPE"));
  if (!dataType) throw new ProgramError("Kiểu dữ liệu Ichi IoT không hợp lệ.", blockId(block));
  const stream = streams.find((item) => item.virtualPin === pin);
  if (!stream) throw new ProgramError(`Virtual Pin ${pin} không có trên thiết bị đã liên kết.`, blockId(block));
  if (!ichiPinSupports(stream, usage, dataType)) throw new ProgramError(`Virtual Pin ${pin} không khớp kiểu hoặc chiều dữ liệu.`, blockId(block));
  return { pin: Number(pin.slice(1)), dataType };
}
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

function peripheralArgs(block: JsonObject, spec: NonNullable<ReturnType<typeof peripheralBlockSpecs.get>>, depth: number, ichi?: IchiContext): Expr[] {
  return spec.args.map((arg): Expr => {
    const name = String(arg.json.name);
    if (arg.json.type === "input_value") {
      const input = branch(block, name);
      if (input) return expression(input, depth + 1, ichi);
    }
    const stored = field(block, name);
    if (arg.json.type === "field_checkbox") return { kind: "boolean", value: stored === "TRUE" || stored === true };
    if (stored !== undefined && arg.options && !arg.options.includes(String(stored))) {
      throw new ProgramError("Tùy chọn của khối thiết bị không hợp lệ.", blockId(block));
    }
    const fallback = stored ?? arg.defaultValue;
    return arg.expression === "number" ? number(Number(fallback)) : { kind: "text", value: String(fallback) };
  });
}

function kitBlock(block: JsonObject, definition: NonNullable<ReturnType<typeof yolobitKitBlocks.get>>, depth: number, ichi?: IchiContext): KitBlock {
  const fields: KitBlock["fields"] = {};
  const values: KitBlock["values"] = {};
  for (const arg of definition.args0) {
    const stored = field(block, arg.name);
    if ((arg.type === "field_dropdown" || arg.type === "kido_field_homebit_pin") && "options" in arg && arg.options) {
      const selected = stored ?? ("defaultValue" in arg ? arg.defaultValue : undefined) ?? arg.options[0][1];
      if (typeof selected !== "string" || !arg.options.some((option) => option[1] === selected)) {
        throw new ProgramError("Tùy chọn thư viện không hợp lệ.", blockId(block));
      }
      fields[arg.name] = selected;
    } else if (arg.type === "kido_field_rover_color") {
      fields[arg.name] = roverColor(block, arg.name, "#ff0000");
    } else if (arg.type === "input_value") {
      const input = branch(block, arg.name);
      values[arg.name] = input ? expression(input, depth + 1, ichi) : number(0);
    }
  }
  return { type: definition.type, fields, values };
}

function expression(block: JsonObject, depth: number, ichi?: IchiContext): Expr;
function expression(block: JsonObject, depth: number, ichi: IchiContext | undefined, allowStatement: true): Expr | undefined;
function expression(block: JsonObject, depth: number, ichi?: IchiContext, allowStatement = false): Expr | undefined {
  const id = blockId(block);
  if (depth > 35) throw new ProgramError("Biểu thức lồng quá sâu.", id);
  const get = (name: string, fallback: Expr = number(0)) => {
    const value = branch(block, name);
    return value ? expression(value, depth + 1, ichi) : fallback;
  };
  const off: Expr = { kind: "boolean", value: false };
  switch (block.type) {
    case ichiIoTBlocks.status:
      requireIchiFirmware(block, ichi);
      return { kind: "ichiConnected", blockId: id };
    case ichiIoTBlocks.read:
      return { kind: "ichiRead", ...ichiPin(block, "receive", ichi), blockId: id };
    case "kido_abs": return { kind: "abs", operand: get("A"), blockId: id };
    case "logic_negate": return { kind: "not", operand: get("BOOL", off), blockId: id };
    case "kido_not": return { kind: "not", operand: get("A", off), blockId: id };
    case "kido_minmax": return { kind: "minmax", op: field(block, "OP") === "MAX" ? "MAX" : "MIN", left: get("A"), right: get("B"), blockId: id };
    case "logic_operation": case "kido_logic": return { kind: "logic", op: field(block, "OP") === "OR" ? "OR" : "AND", left: get("A", off), right: get("B", off), blockId: id };
    case "math_number": return { kind: "number", value: Number(field(block, "NUM") ?? 0), blockId: id };
    case "logic_boolean": return { kind: "boolean", value: field(block, "BOOL") !== "FALSE", blockId: id };
    case "text": return { kind: "text", value: String(field(block, "TEXT") ?? ""), blockId: id };
    case "kido_text_join":
      return { kind: "textJoin", left: get("A", { kind: "text", value: "" }), right: get("B", { kind: "text", value: "" }), blockId: id };
    case "text_length": case "text_isEmpty":
      return { kind: block.type === "text_length" ? "textLength" : "textEmpty", operand: get("VALUE", { kind: "text", value: "" }), blockId: id };
    case "math_modulo": return { kind: "math", op: "MOD", left: get("DIVIDEND"), right: get("DIVISOR", number(1)), blockId: id };
    case "math_round": {
      const mode = field(block, "OP");
      return { kind: "round", mode: mode === "ROUNDUP" ? "up" : mode === "ROUNDDOWN" ? "down" : "nearest", operand: get("NUM"), blockId: id };
    }
    case "kido_ble_message": return { kind: "bleMessage", blockId: id };
    case "kido_ble_connected": return { kind: "bleConnected", blockId: id };
    case "kido_ble_event_number": case "kido_ble_event_text": case "kido_ble_event_name":
      return { kind: "bleEventValue", part: block.type === "kido_ble_event_number" ? "number" : block.type === "kido_ble_event_name" ? "name" : "text", blockId: id };
    case "kido_ble_gamepad": {
      const key = field(block, "KEY") ?? "!B516";
      if (typeof key !== "string" || !/^!B[1-8]1[3-9:]$/.test(key)) throw new ProgramError("Nút tay cầm không hợp lệ.", id);
      return { kind: "text", value: key, blockId: id };
    }
    case "kido_matrix_color": return number(Number.parseInt(roverColor(block, "COLOR", "#ff0000").slice(1), 16));
    case "kido_music_note_value": {
      const note = field(block, "PITCH") ?? "C3";
      if (typeof note !== "string" || !musicNote.test(note)) {
        throw new ProgramError("Nốt nhạc không hợp lệ.", id);
      }
      return { kind: "text", value: note, blockId: id };
    }
    case "kido_elapsed": case "kido_timer_read":
      return { kind: "clock", elapsed: block.type === "kido_elapsed" ? "program" : "timer", blockId: id };
    case "kido_yolo_button": {
      const button = field(block, "BUTTON") ?? "a";
      if (button !== "a" && button !== "b") throw new ProgramError("Chọn nút A hoặc B của Yolo:Bit.", id);
      return { kind: "yoloButton", button, blockId: id };
    }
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
    case "logic_compare": case "kido_compare": {
      const op = String(field(block, "OP") ?? (block.type === "logic_compare" ? "EQ" : "LT"));
      return { kind: "compare", op: stockComparison.get(op) ?? op, left: get("A"), right: get("B"), blockId: id };
    }
    default: {
      const spec = peripheralBlockSpecs.get(String(block.type));
      if (spec?.output && Object.hasOwn(peripheralReads, spec.op)) {
        return { kind: "peripheralRead", op: spec.op as keyof typeof peripheralReads, args: peripheralArgs(block, spec, depth, ichi), blockId: id };
      }
      const kit = yolobitKitBlocks.get(String(block.type));
      if (kit && "output" in kit) return { ...kitBlock(block, kit, depth, ichi), kind: "kitExpression", output: kit.output === "Boolean" ? "boolean" : "number", blockId: id };
      if (allowStatement) return;
      throw new ProgramError("Biểu thức chưa được hỗ trợ: " + String(block.type), id);
    }
  }
}

function statements(first: JsonObject | undefined, depth: number, preview = false, ichi?: IchiContext): Statement[] {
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
      return value ? expression(value, 0, ichi) : fallback;
    };
    const body = (key: string) => statements(branch(block, key), depth + 1, preview, ichi);
    switch (block.type) {
      case ichiIoTBlocks.wifi: case ichiIoTBlocks.connect: case ichiIoTBlocks.update: case ichiIoTBlocks.disconnect: {
        requireIchiFirmware(block, ichi);
        const action = block.type === ichiIoTBlocks.wifi ? "wifi" : block.type === ichiIoTBlocks.connect ? "connect" :
          block.type === ichiIoTBlocks.update ? "update" : "disconnect";
        result.push({ kind: "ichiIoT", action, blockId: id });
        break;
      }
      case ichiIoTBlocks.send: {
        const pin = ichiPin(block, "send", ichi);
        const value = branch(block, "VALUE");
        if (!value) throw new ProgramError(`Gắn giá trị cần gửi lên V${pin.pin}.`, id);
        result.push({ kind: "ichiSend", ...pin, value: expression(value, 0, ichi), blockId: id });
        break;
      }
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
      case "kido_timer_reset": result.push({ kind: "timerReset", blockId: id }); break;
      case "kido_wait_until": case "kido_while": {
        const waiting = block.type === "kido_wait_until";
        const test = get("TEST", { kind: "boolean", value: waiting });
        result.push({ kind: "while",
          test: waiting || field(block, "MODE") === "UNTIL" ? { kind: "not", operand: test, blockId: id } : test,
          body: waiting ? [] : body("BODY"), blockId: id });
        break;
      }
      case "kido_count":
        result.push({ kind: "count", name: String(field(block, "NAME") ?? "v1"),
          from: get("FROM", number(1)), to: get("TO", number(10)), step: get("STEP", number(1)), body: body("BODY"), blockId: id });
        break;
      case "kido_each": {
        const list = branch(block, "LIST");
        const count = list?.type === "lists_create_with" ? listItemCount(list.extraState) : undefined;
        if (count === undefined && (!preview || list)) throw new ProgramError("Gắn một danh sách số vào vòng lặp.", id);
        const items = Array.from({ length: count ?? 0 }, (_, index) => {
          const item = list && branch(list, "ADD" + index);
          return item ? expression(item, 0, ichi) : number(0);
        });
        result.push({ kind: "each", name: String(field(block, "NAME") ?? "v1"), items, body: body("BODY"), blockId: id });
        break;
      }
      case "kido_loop_flow":
        result.push({ kind: "flow", action: field(block, "FLOW") === "CONTINUE" ? "continue" : "break", blockId: id });
        break;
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
      case "kido_yolo_tone": {
        const { FREQUENCY: frequency = 440, MS: ms = 250 } = object(block.fields) ?? {};
        if (typeof frequency !== "number" || !Number.isInteger(frequency) || frequency < 100 || frequency > 5000 ||
            typeof ms !== "number" || !Number.isInteger(ms) || ms < 1 || ms > 1000) {
          throw new ProgramError("Chọn tần số 100–5.000 Hz và thời lượng 1–1.000 ms.", id);
        }
        result.push({ kind: "yoloTone", frequency, ms, blockId: id });
        break;
      }
      case "kido_yolo_image": {
        const image = field(block, "IMAGE") ?? "HAPPY";
        if (image !== "HAPPY" && image !== "SAD" && image !== "HEART") throw new ProgramError("Hình LED ma trận không hợp lệ.", id);
        result.push({ kind: "yoloImage", image, blockId: id });
        break;
      }
      case "kido_yolo_clear": result.push({ kind: "yoloClear", blockId: id }); break;
      case "kido_display_pattern": {
        const pattern = patternCells.map((row) => row.map((cell) => {
          const selected = field(block, cell);
          return selected === "TRUE" || selected === true ? "1" : "0";
        }).join("")).join(":");
        result.push({ kind: "peripheralCommand", op: "displayPattern", args: [{ kind: "text", value: pattern }], blockId: id });
        break;
      }
      case "kido_ble_start": result.push({ kind: "bleStart", blockId: id }); break;
      case "kido_ble_send": result.push({ kind: "bleSend", value: get("TEXT", { kind: "text", value: "" }), blockId: id }); break;
      case "kido_ble_receive": result.push({ kind: "bleReceive", body: body("BODY"), blockId: id }); break;
      case "kido_ble_connect":
        result.push({ kind: "bleConnect", name: get("NAME", { kind: "text", value: "ohstem-yolobit" }), blockId: id });
        break;
      case "kido_ble_nearby": result.push({ kind: "bleConnect", blockId: id }); break;
      case "kido_ble_disconnect": result.push({ kind: "bleDisconnect", blockId: id }); break;
      case "kido_ble_send_number": case "kido_ble_send_pair":
        result.push({ kind: "bleTypedSend", value: get("VALUE", number(0)), ...(block.type === "kido_ble_send_pair" ?
          { name: get("NAME", { kind: "text", value: "giá trị" }) } : {}), blockId: id });
        break;
      case "kido_button_event": case "kido_ble_event":
        throw new ProgramError("Đặt khối sự kiện này riêng trên vùng làm việc.", id);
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
        const spec = peripheralBlockSpecs.get(String(block.type));
        if (spec && !spec.output && Object.hasOwn(peripheralCommands, spec.op)) {
          result.push({ kind: "peripheralCommand", op: spec.op as keyof typeof peripheralCommands, args: peripheralArgs(block, spec, 0, ichi), blockId: id });
          break;
        }
        const kit = yolobitKitBlocks.get(String(block.type));
        if (!kit || !("previousStatement" in kit)) throw new ProgramError("Khối chưa được hỗ trợ: " + String(block.type), id);
        result.push({ ...kitBlock(block, kit, 0, ichi), kind: "kitStatement", blockId: id });
      }
    }
  }
  return result;
}

export type DetachedBlock = { statements: Statement[] } | { expression: Expr } | { list: Expr[] };

export function workspaceToCodePreview(workspace: JsonObject, rover: boolean) {
  const detached: DetachedBlock[] = [];
  const program = translateWorkspace(workspace, rover, detached);
  return { program, detached };
}

export function workspaceToProgram(workspace: JsonObject, rover = false) {
  return translateWorkspace(workspace, rover);
}

export function workspaceToFirmwareProgram(workspace: JsonObject, streams: readonly IchiBlockStream[] = []) {
  return translateWorkspace(workspace, false, undefined, { streams });
}

export function* activeWorkspaceBlocks(workspace: JsonObject) {
  const root = object(workspace.blocks)?.blocks;
  const pending = Array.isArray(root) ? [...root] : [];
  while (pending.length) {
    const block = object(pending.pop());
    if (!block) continue;
    const next = object(block.next)?.block;
    if (next) pending.push(next);
    if (isDisabled(block)) continue;
    yield block;
    for (const input of Object.values(object(block.inputs) ?? {})) {
      const child = object(input)?.block ?? object(input)?.shadow;
      if (child) pending.push(child);
    }
  }
}

export function* activeIchiBlocks(workspace: JsonObject) {
  for (const block of activeWorkspaceBlocks(workspace)) {
    if (typeof block.type === "string" && ichiIoTBlockTypes.has(block.type)) yield block;
  }
}

export function hasIchiIoTBlocks(workspace: JsonObject, type?: string) {
  for (const block of activeIchiBlocks(workspace)) {
    if (!type || block.type === type) return true;
  }
  return false;
}

function translateWorkspace(workspace: JsonObject, rover: boolean, detached?: DetachedBlock[], ichi?: IchiContext) {
  const root = object(workspace.blocks)?.blocks;
  if (root !== undefined && !Array.isArray(root)) throw new ProgramError("Workspace Blockly không hợp lệ.");
  const startup: Statement[] = [];
  const forever: Statement[] = [];
  const events: NonNullable<Program["events"]> = [];
  const deviceEvents: NonNullable<Program["deviceEvents"]> = [];
  const ichiEvents: NonNullable<Program["ichiEvents"]> = [];
  const esp32Peripherals: NonNullable<Program["esp32Peripherals"]> = {};
  for (const value of root ?? []) {
    const block = object(value);
    if (!block || isDisabled(block)) continue;
    const body = () => statements(branch(block, "BODY"), 0, detached !== undefined, ichi);
    if (block.type === "kido_start") startup.push(...body());
    else if (block.type === "kido_forever") forever.push(...body());
    else if (block.type === ichiIoTBlocks.connected || block.type === ichiIoTBlocks.receive) {
      requireIchiFirmware(block, ichi);
      const id = blockId(block);
      if (block.type === ichiIoTBlocks.connected) ichiEvents.push({ trigger: "connected", body: body(), blockId: id });
      else ichiEvents.push({ trigger: "receive", ...ichiPin(block, "receive", ichi), body: body(), blockId: id });
    } else if (typeof block.type === "string" && ichiIoTBlockTypes.has(block.type)) {
      throw new ProgramError("Gắn khối ICHI IOT vào chương trình hoặc một khối sự kiện.", blockId(block));
    } else if (block.type === "kido_esp_buttons") {
      if (rover || esp32Peripherals.buttons) throw new ProgramError("Chỉ dùng một khối cấu hình nút trong dự án ESP32.", blockId(block));
      esp32Peripherals.buttons = { a: Number(field(block, "A") ?? 4), b: Number(field(block, "B") ?? 5) };
    } else if (block.type === "kido_esp_buzzer") {
      if (rover || esp32Peripherals.buzzer !== undefined) throw new ProgramError("Chỉ dùng một khối cấu hình loa trong dự án ESP32.", blockId(block));
      esp32Peripherals.buzzer = Number(field(block, "PIN") ?? 10);
    } else if (block.type === "kido_esp_matrix") {
      if (rover || esp32Peripherals.matrix) throw new ProgramError("Chỉ dùng một khối cấu hình ma trận trong dự án ESP32.", blockId(block));
      esp32Peripherals.matrix = { pin: Number(field(block, "PIN") ?? 7), serpentine: field(block, "LAYOUT") !== "ROWS" };
    } else if (block.type === "kido_homebit_esp_i2c") {
      if (rover || esp32Peripherals.homebitI2c) throw new ProgramError("Đặt một khối cấu hình I²C HOME:BIT trong dự án ESP32.", blockId(block));
      const { SDA = 21, SCL = 22, LCD = "21" } = object(block.fields) ?? {};
      const lcdAddress = LCD === "21" ? 0x21 : LCD === "27" ? 0x27 : LCD === "3F" ? 0x3f : undefined;
      if (typeof SDA !== "number" || typeof SCL !== "number" || SDA === SCL || lcdAddress === undefined) {
        throw new ProgramError("Chọn hai GPIO I²C khác nhau và địa chỉ LCD hợp lệ.", blockId(block));
      }
      esp32Peripherals.homebitI2c = { sda: SDA, scl: SCL, lcdAddress };
    }
    else if (block.type === "kido_button_event" || block.type === "kido_ble_event") {
      const trigger = block.type === "kido_button_event" ? (field(block, "BUTTON") === "b" ? "buttonB" : "buttonA") : field(block, "TRIGGER") ?? "number";
      if (!deviceTriggers.some((value) => value === trigger)) throw new ProgramError("Sự kiện Bluetooth không hợp lệ.", blockId(block));
      deviceEvents.push({ trigger: trigger as DeviceTrigger, body: body(), blockId: blockId(block) });
    }
    else if (block.type === "kido_rover_ir_event" && rover) {
      events.push({ variable: String(field(block, "VARIABLE") ?? "v1"), body: body(), blockId: blockId(block) });
    } else if ((!detached && yolobitKitBlocks.has(String(block.type))) ||
        yolobitKitBlocks.get(String(block.type))?.args0.some((arg) => arg.type === "input_statement")) {
      const definition = yolobitKitBlocks.get(String(block.type))!;
      if (!definition.args0.some((arg) => arg.type === "input_statement")) throw new ProgramError("Hãy gắn khối vào “khi bắt đầu” hoặc “lặp mãi”.", blockId(block));
      const { type, fields } = kitBlock(block, definition, 0, ichi);
      events.push({ variable: fields.VARIABLE, kit: { type, fields }, body: body(), blockId: blockId(block) });
    } else if (detached) {
      if (block.type === "lists_create_with") {
        const count = listItemCount(block.extraState);
        if (count === undefined) throw new ProgramError("Danh sách Blockly không hợp lệ.", blockId(block));
        detached.push({ list: Array.from({ length: count }, (_, index) => {
          const item = branch(block, "ADD" + index);
          return item ? expression(item, 0, ichi) : number(0);
        }) });
      } else {
        const value = expression(block, 0, ichi, true);
        detached.push(value ? { expression: value } : { statements: statements(block, 0, true, ichi) });
      }
    } else if (rover || block.type === "kido_rover_ir_event") {
      throw new ProgramError(rover ? "Hãy gắn khối Rover vào “khi bắt đầu”, “lặp mãi” hoặc sự kiện hồng ngoại." : "Khối hồng ngoại Rover cần dự án Yolo:Bit Rover.", blockId(block));
    }
  }
  return validateProgram({ version: 1, startup, forever, ...(events.length ? { events } : {}), ...(deviceEvents.length ? { deviceEvents } : {}),
    ...(ichiEvents.length ? { ichiEvents } : {}),
    ...(Object.keys(esp32Peripherals).length ? { esp32Peripherals } : {}) });
}
