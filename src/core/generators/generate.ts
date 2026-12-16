import { isYolobit } from "@/core/boards/yolobit";
import { compareOps, mathOps, ProgramError, type Expr, type Program, type Statement } from "@/core/ir/program";
import type { BoardId, TextLanguage } from "@/types/studio";
import { idfTargets } from "@/configs/compiler.config";
import { kidoBleProgram } from "@/core/connection/ble-protocol";

const variables = ["v1", "v2", "v3", "v4", "v5"];
export const textLanguageLabels = { javascript: "JavaScript", python: "Python", cpp: "C++" };
export const textExtensions = { javascript: "js", python: "py", cpp: "cpp" };


export function generateEspIdfProgram(program: Program, board: BoardId) {
  if (isYolobit(board)) throw new ProgramError("ESP-IDF dùng cho dự án ESP32.");
  if (!program.startup.length && !program.forever.length) throw new ProgramError("Hãy thêm ít nhất một lệnh vào chương trình.");
  return emitCode(program, "cpp", board, "esp-idf");
}

export function generateCode(program: Program, language: TextLanguage, board: BoardId, execution: "file" | "usb" = "file") {
  return emitCode(program, language, board, execution);
}

function emitCode(program: Program, language: TextLanguage, board: BoardId, execution: "file" | "usb" | "esp-idf") {
  if (program.events?.length) throw new ProgramError("Khối hồng ngoại Rover cần dự án Yolo:Bit Rover.", program.events[0].blockId);
  const python = language === "python";
  const usb = python && execution === "usb";
  const cpp = language === "cpp";
  const idf = cpp && execution === "esp-idf";
  const sensorPin = board === "esp32-s3" || board === "esp32-c3" ? 4 : 34;
  const end = python ? "" : ";";
  let loopIndex = 0;
  const bool = (value: boolean) => python ? value ? "True" : "False" : String(value);
  const pinFunction = usb ? "_kido_pin" : "Pin";
  const logFunction = usb ? "_kido_log" : "print";
  const unsupported = (node: { blockId?: string }): never => {
    throw new ProgramError("Khối này chưa hỗ trợ khi nạp chương trình ESP-IDF.", node.blockId);
  };
  const requireBleFirmware = (node: { blockId?: string }) => {
    if (!idf) throw new ProgramError("Khối Bluetooth LE cần nạp firmware ESP32 bằng ESP-IDF hoặc PlatformIO.", node.blockId);
  };
  function expression(node: Expr, received?: string): string {
    const render = (value: Expr) => expression(value, received);
    switch (node.kind) {
      case "kitExpression": throw new ProgramError("Khối thư viện này cần dự án Yolo:Bit.", node.blockId);
      case "bleConnected":
        requireBleFirmware(node);
        return "kido_ble_connected()";
      case "bleMessage":
        requireBleFirmware(node);
        if (!received) throw new ProgramError("Đặt khối văn bản BLE bên trong khối nếu có tin nhắn BLE.", node.blockId);
        return received + ".text()";
      case "number": return idf && Number.isInteger(node.value) ? `${node.value}.0` : String(node.value);
      case "variable": return node.name;
      case "boolean": return bool(node.value);
      case "text": {
        if (!idf) return JSON.stringify(node.value);
        const bytes = new TextEncoder().encode(node.value);
        const literal = Array.from(bytes, (byte) => "\\" + byte.toString(8).padStart(3, "0")).join("");
        return `std::string_view("${literal}", ${bytes.length})`;
      }
      case "roverDistance": case "roverLine": case "roverLineValue": case "roverLinePattern": case "roverIrReceived":
        throw new ProgramError("Khối Rover cần dự án Yolo:Bit Rover.", node.blockId);
      case "light": return idf ? `kido_light_percent<${sensorPin}>()` : python ? "light_percent()" : cpp ? "lightPercent()" : "studio.lightPercent()";
      case "adc": return idf ? `kido_adc_read<${node.pin}>()` : python ? `(ADC(Pin(${node.pin})).read_u16() >> 4)` : cpp ? `analogRead(${node.pin})` : `studio.analogRead(${node.pin})`;
      case "read": return idf ? `kido_read<${node.pin}>()` : python ? "Pin(" + node.pin + ").value() == 1" : cpp ? "digitalRead(" + node.pin + ") == HIGH" : "studio.digitalRead(" + node.pin + ")";
      case "abs": return (python ? "abs" : cpp ? "fabs" : "Math.abs") + "(" + render(node.operand) + ")";
      case "minmax": {
        const name = node.op === "MIN" ? "min" : "max";
        const cast = cpp ? "(double)" : "";
        return (python || cpp ? name : "Math." + name) + "(" + cast + render(node.left) + ", " + cast + render(node.right) + ")";
      }
      case "not": return (python ? "(not (" : "(!(") + render(node.operand) + "))";
      case "logic": {
        const operator = node.op === "AND" ? (python ? "and" : "&&") : (python ? "or" : "||");
        return "(" + render(node.left) + " " + operator + " " + render(node.right) + ")";
      }
      case "math":
        if (node.op === "POWER") {
          const left = render(node.left);
          const right = render(node.right);
          return cpp ? "pow(" + left + ", " + right + ")" : "((" + left + ") ** (" + right + "))";
        }
        return "(" + (cpp ? "(double)" : "") + render(node.left) + " " + mathOps[node.op as keyof typeof mathOps] + " " + render(node.right) + ")";
      case "compare": {
        const op = node.op === "EQ" && !python && !cpp ? "===" : node.op === "NE" && !python && !cpp ? "!==" : compareOps[node.op as keyof typeof compareOps];
        const operand = (value: Expr) => cpp && !idf && value.kind === "text" ? "String(" + render(value) + ")" : render(value);
        return "(" + operand(node.left) + " " + op + " " + operand(node.right) + ")";
      }
    }
  }
  function lines(nodes: Statement[], depth: number, received?: string): string[] {
    const indent = "  ".repeat(depth);
    if (!nodes.length) return python ? [indent + "pass"] : [];
    const result: string[] = [];
    for (const node of nodes) {
      const emit = (line: string) => result.push(indent + line);
      const val = "value" in node ? expression(node.value, received) : "";
      switch (node.kind) {
        case "kitStatement": throw new ProgramError("Khối thư viện này cần dự án Yolo:Bit.", node.blockId);
        case "mode":
          emit(idf ? `kido_mode<${node.pin}, GPIO_MODE_${node.mode}>();` : python ? pinFunction + "(" + node.pin + ", Pin." + (node.mode === "INPUT" ? "IN" : "OUT") + ")" :
            cpp ? "pinMode(" + node.pin + ", " + node.mode + ");" : "studio.pinMode(" + node.pin + ", " + JSON.stringify(node.mode) + ");");
          break;
        case "write":
          emit(idf ? `kido_write<${node.pin}>(${val});` : python ? pinFunction + "(" + node.pin + ", Pin.OUT).value(int(" + val + "))" :
            cpp ? "digitalWrite(" + node.pin + ", (" + val + ") ? HIGH : LOW);" : "studio.digitalWrite(" + node.pin + ", " + val + ");");
          break;
        case "delay":
          emit(idf ? `kido_delay(${val});` : python ? usb ? "_kido_wait(" + val + ")" : "sleep_ms(max(0, int(" + val + ")))" : cpp ? "delay((unsigned long)max(0.0, (double)(" + val + ")));" : "await studio.delay(" + val + ");");
          break;
        case "log":
          emit((idf ? "kido_log" : python ? logFunction : cpp ? "Serial.println" : "studio.log") + "(" + val + ")" + end);
          break;
        case "set": emit(node.name + " = " + val + end); break;
        case "pwm": case "servo": {
          if (idf) {
            emit(`kido_signal<${node.pin}, kido_live::${node.kind}>(${val});`);
            break;
          }
          const method = node.kind === "pwm" ? "pwm" : "servo";
          emit((python ? "write_" : cpp ? "" : "studio.") + method + "(" + node.pin + ", " + val + ")" + end);
          break;
        }
        case "motor": {
          if (idf) {
            emit(`kido_signal<${node.pin}, kido_live::motor, ${node.reversePin}>(${val});`);
            break;
          }
          const fn = python ? "write_pwm" : cpp ? "pwm" : "studio.pwm";
          const speed = "motorSpeed" + ++loopIndex;
          emit((python ? "" : cpp ? "double " : "const ") + speed + " = " + val + end);
          const max = python || cpp ? "max" : "Math.max";
          emit(fn + "(" + node.pin + ", " + max + "(" + (cpp ? "0.0" : "0") + ", " + speed + "))" + end);
          emit(fn + "(" + node.reversePin + ", " + max + "(" + (cpp ? "0.0" : "0") + ", -" + speed + "))" + end);
          break;
        }
        case "roverMove": case "roverStop": case "roverServo": case "roverServo360": case "roverSpeedRatio": case "roverRgb": case "roverWheels": case "roverWhiteLed": case "roverIrClear":
          throw new ProgramError("Khối Rover cần dự án Yolo:Bit Rover.", node.blockId);
        case "wifi":
          if (idf) unsupported(node);
          emit((python ? "print" : cpp ? "Serial.println" : "studio.log") + '("Wi-Fi demo: on")' + end);
          break;
        case "bleStart":
          requireBleFirmware(node);
          emit("kido_ble_start();");
          break;
        case "bleSend":
          requireBleFirmware(node);
          if (node.value.kind === "text" && (!node.value.value || new TextEncoder().encode(node.value.value).length > kidoBleProgram.maxBytes)) {
            throw new ProgramError(`Văn bản BLE cần từ 1 đến ${kidoBleProgram.maxBytes} byte UTF-8.`, node.blockId);
          }
          emit("kido_ble_send(" + val + ");");
          break;
        case "bleReceive": {
          requireBleFirmware(node);
          const message = "bleMessage" + ++loopIndex;
          emit("if (KidoBleMessage " + message + "{}; kido_ble_receive(" + message + ")) {");
          result.push(...lines(node.body, depth + 1, message));
          emit("}");
          break;
        }
        case "publish": {
          if (idf) unsupported(node);
          const channel = JSON.stringify("IoT demo " + node.channel + ": ");
          if (cpp) emit("Serial.print(" + channel + "); Serial.println(" + val + ");");
          else emit(python ? logFunction + "(" + channel + " + str(" + val + "))" : "studio.log(" + channel + " + String(" + val + "));");
          break;
        }
        case "repeat": {
          const counter = "i" + ++loopIndex;
          emit(python ? "for " + counter + " in range(max(0, int(" + val + "))):" :
            "for (" + (cpp ? "int" : "let") + " " + counter + " = 0, n" + loopIndex + " = " +
            (idf ? "kido_repeat_count(" + val + ")" : cpp ? "(int)(" + val + ")" : "Math.floor(" + val + ")") + "; " + counter + " < n" + loopIndex +
            (idf ? " && kido_live::persistent_enabled()" : "") + "; " + counter + "++) {");
          if (idf) result.push(indent + `  if ((${counter} & 255) == 255) kido_delay(1);`);
          if (usb) result.push(indent + "  if _kido_remaining() <= 0:", indent + "    break");
          result.push(...lines(node.body, depth + 1, received));
          if (!python) emit("}");
          break;
        }
        case "if":
          emit(python ? "if " + expression(node.test, received) + ":" : "if (" + expression(node.test, received) + ") {");
          result.push(...lines(node.then, depth + 1, received));
          if (node.otherwise.length) {
            emit(python ? "else:" : "} else {");
            result.push(...lines(node.otherwise, depth + 1, received));
          }
          if (!python) emit("}");
          break;
      }
    }
    return result;
  }

  if (python) return [
    "# Kido Code · MicroPython ESP32", "from machine import ADC, PWM, Pin", "from time import sleep_ms", "",
    "def light_percent():", "  return ADC(Pin(" + sensorPin + ")).read_u16() * 100 / 65535", "",
    "_pwm = {}", "def pwm_output(pin, frequency):", "  if pin not in _pwm:", "    _pwm[pin] = PWM(Pin(pin))",
    "  channel = _pwm[pin]", "  if channel.freq() != frequency:", "    channel.freq(frequency)", "  return channel", "",
    "def write_pwm(pin, value):", "  pwm_output(pin, 1000).duty_u16(int(max(0, min(100, value)) * 65535 / 100))", "",
    "def write_servo(pin, value):", "  pwm_output(pin, 50).duty_u16(int((0.5 + max(0, min(180, value)) / 90) * 65535 / 20))", "",
    ...variables.map((name) => name + " = 0"), "",
    ...(usb ? [...usbPythonSetup, "try:", ...lines(program.startup, 1),
      ...(program.forever.length ? ["  while _kido_remaining() > 0:", ...lines(program.forever, 2), "    _kido_wait(1)"] : []),
      "finally:", "  _kido_cleanup()"] : [...lines(program.startup, 0), "",
      ...(program.forever.length ? ["while True:", ...lines(program.forever, 1), "  sleep_ms(1)"] : [])]), "",
  ].join("\n");

  if (idf && !isYolobit(board)) return [
    "// Kido Code · ESP-IDF", '#include "kido_idf_program.hpp"',
    `#if !defined(CONFIG_IDF_TARGET_${idfTargets[board].toUpperCase()})`,
    `#error Select ESP-IDF target ${idfTargets[board]} for this Blockly project`, "#endif", "",
    "void kido_run_program() {", ...variables.map((name) => `  [[maybe_unused]] double ${name} = 0;`),
    ...lines(program.startup, 1),
    ...(program.forever.length ? ["  while (kido_live::persistent_enabled()) {", ...lines(program.forever, 2), "    kido_delay(1);", "  }"] : []),
    "}", "",
  ].join("\n");

  if (cpp) return [
    "// Kido Code · Arduino ESP32 (core 3.x)", "#include <Arduino.h>", "",
    "double lightPercent() { return analogRead(" + sensorPin + ") * 100.0 / 4095; }",
    "void pwmOutput(int pin, int frequency, int bits, uint32_t duty) {",
    "  static int frequencies[49] = {};", "  if (frequencies[pin] != frequency) {",
    "    if (frequencies[pin]) ledcDetach(pin);", "    if (!ledcAttach(pin, frequency, bits)) return;",
    "    frequencies[pin] = frequency;", "  }", "  ledcWrite(pin, duty);", "}",
    "void pwm(int pin, double value) { pwmOutput(pin, 1000, 8, constrain(value, 0.0, 100.0) * 255 / 100); }",
    "void servo(int pin, double value) { pwmOutput(pin, 50, 14, (0.5 + constrain(value, 0.0, 180.0) / 90) * 16383 / 20); }", "",
    ...variables.map((name) => "double " + name + " = 0;"), "",
    "void setup() {", "  Serial.begin(115200);", ...lines(program.startup, 1), "}", "",
    "void loop() {", ...lines(program.forever, 1), "  delay(1);", "}", "",
  ].join("\n");

  return [
    "// Kido Code · JavaScript (API studio)", "export async function run(studio) {",
    ...variables.map((name) => "  let " + name + " = 0;"), ...lines(program.startup, 1),
    ...(program.forever.length ? ["  while (studio.running()) {", ...lines(program.forever, 2), "    await studio.delay(1);", "  }"] : []),
    "}", "",
  ].join("\n");
}

const usbPythonSetup = [
  "from time import ticks_ms, ticks_add, ticks_diff",
  "_kido_deadline = ticks_add(ticks_ms(), 60000)",
  "_kido_outputs = set()",
  "_kido_log_bytes = 0",
  "def _kido_remaining():",
  "  return ticks_diff(_kido_deadline, ticks_ms())",
  "def _kido_wait(ms):",
  "  sleep_ms(max(0, min(int(ms), _kido_remaining())))",
  "def _kido_log(value):",
  "  global _kido_log_bytes",
  "  if _kido_log_bytes <= 8192:",
  "    text = str(value).replace(chr(4), '')",
  "    _kido_log_bytes += len(text.encode()) + 2",
  "    if _kido_log_bytes <= 8192:",
  "      print(text)",
  "def _kido_pin(pin, mode):",
  "  if pin in _pwm:",
  "    _pwm[pin].deinit()",
  "    del _pwm[pin]",
  "  channel = Pin(pin, mode)",
  "  if mode == Pin.OUT:",
  "    _kido_outputs.add(pin)",
  "  else:",
  "    _kido_outputs.discard(pin)",
  "  return channel",
  "def _kido_cleanup():",
  "  for pin in list(_pwm):",
  "    _pwm[pin].deinit()",
  "    del _pwm[pin]",
  "    _kido_outputs.add(pin)",
  "  for pin in list(_kido_outputs):",
  "    Pin(pin, Pin.OUT).value(0)",
  "    _kido_outputs.discard(pin)", "",
];
