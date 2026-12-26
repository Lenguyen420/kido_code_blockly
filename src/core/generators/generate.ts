import { isYolobit } from "@/core/boards/yolobit";
import { compareOps, mathOps, ProgramError, type Expr, type Program, type Statement } from "@/core/ir/program";
import type { BoardId, TextLanguage } from "@/types/studio";
import { idfTargets } from "@/configs/compiler.config";
import { kidoBleProgram } from "@/core/connection/ble-protocol";
import { matrixImages } from "@/core/ir/peripherals";
import { matrixFont, matrixText } from "@/core/ir/matrix-font";
import { createHomebitEsp32 } from "@/core/extensions/homebit-v3/esp32";
import type { DetachedBlock } from "@/core/blockly/translate";
import { previewHardwareExpression, previewHardwareStatement } from "./preview-hardware";
import { ichiEventFunctions } from "./ichi-iot";

const variables = ["v1", "v2", "v3", "v4", "v5"];
export const textLanguageLabels = { javascript: "JavaScript", python: "Python", cpp: "C++" };
export const textExtensions = { javascript: "js", python: "py", cpp: "cpp" };


export function generateEspIdfProgram(program: Program, board: BoardId) {
  if (isYolobit(board)) throw new ProgramError("ESP-IDF dùng cho dự án ESP32.");
  if (!program.startup.length && !program.forever.length && !program.deviceEvents?.length && !program.events?.length && !program.ichiEvents?.length) {
    throw new ProgramError("Hãy thêm ít nhất một lệnh vào chương trình.");
  }
  return emitCode(program, "cpp", board, "esp-idf");
}

export function generateCode(program: Program, language: TextLanguage, board: BoardId, execution: "file" | "usb" = "file") {
  return emitCode(program, language, board, execution);
}

export function generateCodePreview(program: Program, language: TextLanguage, board: BoardId, detached: DetachedBlock[], nativeSource?: string) {
  if (nativeSource !== undefined && !detached.length) return { source: nativeSource, requiresAdapter: false };
  const preview = { detached, nativeSource, requiresAdapter: false };
  const source = emitCode(nativeSource === undefined ? program : { version: 1, startup: [], forever: [] }, language, board, "file", preview);
  return { source, requiresAdapter: preview.requiresAdapter };
}

function emitCode(program: Program, language: TextLanguage, board: BoardId, execution: "file" | "usb" | "esp-idf",
  preview?: { detached: DetachedBlock[]; nativeSource?: string; requiresAdapter: boolean }) {
  const roverEvent = program.events?.find((event) => !event.kit);
  if (!preview && roverEvent) throw new ProgramError("Khối hồng ngoại Rover cần dự án Yolo:Bit Rover.", roverEvent.blockId);
  const python = language === "python";
  const usb = python && execution === "usb";
  const cpp = language === "cpp";
  const idf = cpp && execution === "esp-idf";
  const homebit = idf && !isYolobit(board) ? createHomebitEsp32(board, program.esp32Peripherals) : undefined;
  let receivedIr: string | undefined;
  const sensorPin = board === "esp32-s3" || board === "esp32-c3" ? 4 : 34;
  const end = python ? "" : ";";
  let loopIndex = 0;
  let usesClock = false;
  let usesRgb = false;
  let usesRounding = false;
  let usesTextLength = false;
  let usesMusicTempo = false;
  let legacyBleReceive = false;
  let usesBle = false;
  let usesIchi = false;
  let usesButtons = false;
  let usesMatrix = false;
  let usesMatrixFont = false;
  const buttons = program.esp32Peripherals?.buttons;
  const buzzer = program.esp32Peripherals?.buzzer;
  const matrix = program.esp32Peripherals?.matrix;
  let deviceEvent: NonNullable<Program["deviceEvents"]>[number] | undefined;
  const now = idf ? "(esp_timer_get_time() / 1000)" : cpp ? "millis()" : python ? "ticks_ms()" : "performance.now()";
  const pause = idf ? "kido_delay(5);" : cpp ? "delay(5);" : usb ? "_kido_wait(5)" : python ? "sleep_ms(5)" : "await studio.delay(5);";
  const bool = (value: boolean) => python ? value ? "True" : "False" : String(value);
  const pinFunction = usb ? "_kido_pin" : "Pin";
  const logFunction = usb ? "_kido_log" : "print";
  const hardwareCall = (method: string, ...args: (number | string)[]) => {
    if (preview) preview.requiresAdapter = true;
    const namespace = python ? "kido." : cpp ? "kido::" : "studio.hardware.";
    return `${namespace}${method}(${args.join(", ")})`;
  };
  const condition = (value: string) => python ? `if ${value}:` : `if (${value}) {`;
  const unsupported = (node: { blockId?: string }): never => {
    throw new ProgramError("Khối này chưa hỗ trợ khi nạp chương trình ESP-IDF.", node.blockId);
  };
  const requireBleFirmware = (node: { blockId?: string }) => {
    if (!idf) throw new ProgramError("Khối Bluetooth LE cần nạp firmware ESP32 bằng ESP-IDF hoặc PlatformIO.", node.blockId);
    usesBle = true;
  };
  const requireIchiFirmware = (node: { blockId?: string }) => {
    if (!idf) throw new ProgramError("Khối ICHI IOT cần ESP-IDF hoặc PlatformIO (ESP-IDF).", node.blockId);
    usesIchi = true;
  };
  const requireButtons = (node: { blockId?: string }) => {
    if (!idf || !buttons) throw new ProgramError("Thêm khối cấu hình nút ESP32 trong nhóm GPIO và nạp bằng ESP-IDF hoặc PlatformIO.", node.blockId);
    usesButtons = true;
  };
  const requireBuzzer = (node: { blockId?: string }) => {
    if (!idf || buzzer === undefined) throw new ProgramError("Thêm khối cấu hình loa ESP32 trong nhóm GPIO và nạp bằng ESP-IDF hoặc PlatformIO.", node.blockId);
    return buzzer;
  };
  const requireMatrix = (node: { blockId?: string }) => {
    if (!idf || !matrix) throw new ProgramError("Thêm khối cấu hình ma trận WS2812 trong nhóm GPIO và nạp bằng ESP-IDF hoặc PlatformIO.", node.blockId);
    usesMatrix = true;
  };
  function expression(node: Expr, received?: string): string {
    const render = (value: Expr) => expression(value, received);
    if (preview) {
      const hardware = previewHardwareExpression(node, hardwareCall, render);
      if (hardware !== undefined) return hardware;
    }
    switch (node.kind) {
      case "ichiConnected":
        requireIchiFirmware(node);
        return "kido_ichi_iot::connected()";
      case "ichiRead":
        requireIchiFirmware(node);
        return `kido_ichi_iot::read_${node.dataType}(${node.pin})`;
      case "kitExpression":
        if (!homebit) throw new ProgramError("Trên ESP32, khối HOME:BIT cần nạp bằng ESP-IDF hoặc PlatformIO.", node.blockId);
        return homebit.render(node, render, receivedIr);
      case "yoloButton":
        requireButtons(node);
        return `_kido_button_${node.button}.down()`;
      case "bleConnected":
        requireBleFirmware(node);
        return "kido_ble_connected()";
      case "bleMessage":
        requireBleFirmware(node);
        if (!received) throw new ProgramError("Đặt khối văn bản BLE bên trong khối nếu có tin nhắn BLE.", node.blockId);
        return received + ".text()";
      case "number": return idf && Number.isInteger(node.value) ? `${node.value}.0` : String(node.value);
      case "variable": return node.name;
      case "clock": {
        usesClock = true;
        const origin = node.elapsed === "program" ? "_kido_started" : "_kido_timer";
        if (python) return `ticks_diff(${now}, ${origin})`;
        const elapsed = `(${now} - ${origin})`;
        return cpp ? `static_cast<double>(${elapsed})` : `Math.floor(${elapsed})`;
      }
      case "peripheralRead": {
        if (node.op === "brightness") return idf ? `kido_light_percent<${sensorPin}>()` : python ? "light_percent()" : cpp ? "lightPercent()" : "studio.lightPercent()";
        if (node.op === "buttonCount") {
          requireButtons(node);
          const button = node.args[0];
          if (button.kind !== "text" || (button.value !== "a" && button.value !== "b")) throw new ProgramError("Chọn nút A hoặc B.", node.blockId);
          return `_kido_button_${button.value}.take()`;
        }
        if (node.op === "tempo") { usesMusicTempo = true; return "_kido_bpm"; }
        if (node.op === "rgb") {
          usesRgb = true;
          return `_kido_rgb(${node.args.map(render).join(", ")})`;
        }
        throw new ProgramError("Khối cảm biến này cần phần cứng và trình điều khiển tương ứng trên ESP32.", node.blockId);
      }
      case "bleEventValue": {
        requireBleFirmware(node);
        const trigger = deviceEvent?.trigger;
        if (node.part === "number" && (trigger === "number" || trigger === "name_value")) return "_kido_packet.value";
        if (node.part === "name" && trigger === "name_value") return "_kido_packet.name";
        if (node.part === "text" && trigger === "string") return "_kido_message.text()";
        throw new ProgramError("Đặt giá trị Bluetooth trong đúng khối sự kiện nhận dữ liệu.", node.blockId);
      }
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
      case "round": {
        usesRounding = true;
        const func = node.mode === "up" ? "ceil" : "floor";
        const value = render(node.operand) + (node.mode === "nearest" ? " + 0.5" : "");
        return `${python ? "_kido_math." : cpp ? "" : "Math."}${func}(${value})`;
      }
      case "textJoin": {
        const a = render(node.left), b = render(node.right);
        return idf ? `(std::string(${a}) + std::string(${b}))` : cpp ? `(String(${a}) + String(${b}))` : `(${a} + ${b})`;
      }
      case "textLength": {
        const value = render(node.operand);
        usesTextLength = true;
        return python ? `len(${value})` : idf ? `_kido_text_length(${value})`
          : cpp ? `_kido_text_length(String(${value}).c_str())` : `Array.from(${value}).length`;
      }
      case "textEmpty": {
        const value = render(node.operand);
        return python ? `(not ${value})` : idf ? `(${value}).empty()`
          : cpp ? `(String(${value}).length() == 0)` : `(${value}).length === 0`;
      }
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
        if (node.op === "MOD" && !python) {
          const a = render(node.left), b = render(node.right);
          return cpp ? `([](double a, double b) { return a - b * floor(a / b); })(${a}, ${b})`
            : `((a, b) => a - b * Math.floor(a / b))(${a}, ${b})`;
        }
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
      if (preview) {
        const hardware = previewHardwareStatement(node, hardwareCall, (arg) => expression(arg, received));
        if (hardware !== undefined) {
          emit(hardware + end);
          continue;
        }
        if (node.kind === "bleReceive") {
          emit(condition(hardwareCall("bleReceive")));
          result.push(...lines(node.body, depth + 1));
          if (!python) emit("}");
          continue;
        }
      }
      const val = "value" in node ? expression(node.value, received) : "";
      switch (node.kind) {
        case "ichiIoT":
          requireIchiFirmware(node);
          emit(`kido_ichi_iot::${node.action === "wifi" ? "connect_wifi" : node.action}();`);
          break;
        case "ichiSend":
          requireIchiFirmware(node);
          emit(`kido_ichi_iot::publish_${node.dataType}(${node.pin}, ${val});`);
          break;
        case "kitStatement":
          if (!homebit) throw new ProgramError("Trên ESP32, khối HOME:BIT cần nạp bằng ESP-IDF hoặc PlatformIO.", node.blockId);
          for (const line of homebit.render(node, (arg) => expression(arg, received), receivedIr).split("\n")) emit(line + ";");
          break;
        case "yoloTone":
          emit(`kido_play_tone<${requireBuzzer(node)}>(${node.frequency}, ${node.ms});`);
          break;
        case "yoloImage": case "yoloClear":
          requireMatrix(node);
          emit(node.kind === "yoloClear" ? "_kido_matrix.fill(0);" : `_kido_matrix.pattern("${matrixImages[node.image]}");`);
          break;
        case "peripheralCommand": {
          const [a, b, c] = node.args.map((arg) => expression(arg, received));
          if (node.op === "tempo" || node.op === "resetMusic") {
            usesMusicTempo = true;
            const bounded = (value: string, lower: number, upper: number) => python
              ? `int(max(${lower}, min(${upper}, ${value})))`
              : cpp ? `static_cast<int>(fmax(${lower}, fmin(${upper}, ${value})))`
                : `Math.trunc(Math.max(${lower}, Math.min(${upper}, ${value})))`;
            emit(`_kido_ticks = ${node.op === "tempo" ? bounded(a, 1, 16) : 4}${end}`);
            emit(`_kido_bpm = ${node.op === "tempo" ? bounded(b, 30, 300) : 120}${end}`);
            break;
          }
          if (node.op === "rest") {
            usesMusicTempo = true;
            const ms = `(60000.0 / _kido_ticks / _kido_bpm * ${a})`;
            emit(idf ? `kido_delay(${ms});` : cpp ? `delay((unsigned long)fmax(0, fmin(32000, ${ms})));`
              : usb ? `_kido_wait(${ms})` : python ? `sleep_ms(int(max(0, min(32000, ${ms}))))` : `await studio.delay(Math.max(0, Math.min(32000, ${ms})));`);
            break;
          }
          if (node.op === "tone") { emit(`kido_play_tone<${requireBuzzer(node)}>(${a}, ${b});`); break; }
          if (node.op === "note") {
            const pin = requireBuzzer(node);
            usesMusicTempo = true;
            emit(`kido_play_tone<${pin}>(kido_note_hz(${a}), 60000.0 / _kido_ticks / _kido_bpm * ${b});`);
            break;
          }
          if (node.op === "stopMusic") { emit(`kido_live::persistent_tone(${requireBuzzer(node)}, 0);`); break; }
          if (node.op === "melody") throw new ProgramError("Bài nhạc có sẵn cần thư viện nhạc tích hợp của Yolo:Bit.", node.blockId);
          requireMatrix(node);
          if (node.op === "displayText" || node.op === "displayNumber") {
            usesMatrixFont = true;
            const value = node.op === "displayText" && node.args[0].kind === "text"
              ? expression({ kind: "text", value: matrixText(node.args[0].value) }, received) : a;
            emit(`_kido_matrix.${node.op === "displayText" ? "scroll" : "scroll_number"}(${value}, _kido_glyph);`);
          } else {
            const command = {
              pixel: `set(${a}, ${b}, ${c})`, pixelOff: `set(${a}, ${b}, 0)`, fill: `fill(${a})`,
              graph: `graph(${a}, ${b})`, brightness: `brightness(${a})`, displayPattern: `pattern(${a})`,
            }[node.op];
            emit(`_kido_matrix.${command};`);
          }
          break;
        }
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
        case "timerReset":
          usesClock = true;
          emit(`_kido_timer = ${now}${end}`);
          break;
        case "flow": emit(node.action + end); break;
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
        case "bleConnect":
          throw new ProgramError("Firmware ESP32 hiện nhận kết nối từ ứng dụng. Lệnh tìm và kết nối bo khác dùng trên Yolo:Bit.", node.blockId);
        case "bleDisconnect":
          requireBleFirmware(node);
          emit("kido_ble_disconnect();");
          break;
        case "bleTypedSend":
          requireBleFirmware(node);
          emit(`(void)kido_ble_send_value(${val}${node.name ? ", " + expression(node.name, received) : ""});`);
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
          legacyBleReceive = true;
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
        case "while": {
          const condition = expression(node.test, received);
          const check = idf ? `kido_live::persistent_enabled() && (${condition})` : usb ? `_kido_remaining() > 0 and (${condition})` : condition;
          emit(python ? `while ${check}:` : `while (${check}) {`);
          emit("  " + pause);
          if (node.body.length) result.push(...lines(node.body, depth + 1, received));
          if (!python) emit("}");
          break;
        }
        case "count": {
          const index = ++loopIndex;
          const from = `_kido_from${index}`, to = `_kido_to${index}`, step = `_kido_step${index}`, counter = `_kido_i${index}`;
          const declaration = python ? "" : cpp ? "const double " : "const ";
          const abs = python ? "abs" : cpp ? "fabs" : "Math.abs";
          emit(`${declaration}${from} = ${expression(node.from, received)}${end}`);
          emit(`${declaration}${to} = ${expression(node.to, received)}${end}`);
          emit(`${declaration}${step} = ${abs}(${expression(node.step, received)})${end}`);
          if (python) {
            emit(`for ${counter} in range(1000 if ${step} else 0):`);
            emit(`  if ${usb ? "_kido_remaining() <= 0 or " : ""}${counter} * ${step} > abs(${to} - ${from}):`);
            emit("    break");
            emit(`  ${node.name} = ${from} + ${counter} * ${step} * (1 if ${to} >= ${from} else -1)`);
          } else {
            emit(`for (${cpp ? "int" : "let"} ${counter} = 0; ${counter} < 1000 && ${step} > 0 && ${counter} * ${step} <= ${abs}(${to} - ${from})${idf ? " && kido_live::persistent_enabled()" : ""}; ++${counter}) {`);
            emit(`  ${node.name} = ${from} + ${counter} * ${step} * (${to} >= ${from} ? 1 : -1);`);
          }
          if (node.body.length) result.push(...lines(node.body, depth + 1, received));
          if (!python) emit("}");
          break;
        }
        case "each": {
          if (!node.items.length) {
            if (python) emit("pass");
            break;
          }
          const items = node.items.map((item) => expression(item, received)).join(", ");
          const name = `_kido_item${++loopIndex}`;
          if (python) {
            emit(`for ${node.name} in [${items}]:`);
            if (usb) { emit("  if _kido_remaining() <= 0:"); emit("    break"); }
          } else {
            if (cpp) {
              emit(`const double ${name}s[] = {${items}};`);
              emit(`for (const double ${name} : ${name}s) {`);
              if (idf) emit("  if (!kido_live::persistent_enabled()) break;");
            } else emit(`for (const ${name} of [${items}]) {`);
            emit(`  ${node.name} = ${name};`);
          }
          if (node.body.length) result.push(...lines(node.body, depth + 1, received));
          else if (python) emit("  pass");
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

  const startup = lines(program.startup, idf ? 2 : python && !usb ? 0 : 1);
  const loopDepth = python && !usb || cpp && !idf ? 1 : 2;
  const forever = lines(program.forever, loopDepth);
  const deviceHandlers = program.deviceEvents ?? [];
  const dispatch: string[] = [];
  const lessonFunctions: string[] = [];
  const lessonSteps: string[] = [];
  function addLessonStep(name: string, body: string[]) {
    lessonFunctions.push(`  void ${name}() {`, ...body, "  }", "");
    lessonSteps.push(`    bai_hoc.${name}();`);
  }
  if (program.ichiEvents?.length) {
    requireIchiFirmware(program.ichiEvents[0]);
    const { functions, dispatch, listeners } = ichiEventFunctions(program.ichiEvents, (body) => lines(body, 2));
    lessonFunctions.push(...functions);
    startup.unshift(...listeners);
    addLessonStep("xu_ly_su_kien_ichi_iot", dispatch);
  }
  if (preview) {
    const setup = [];
    if (buttons) setup.push(hardwareCall("configureButtons", buttons.a, buttons.b));
    if (buzzer !== undefined) setup.push(hardwareCall("configureBuzzer", buzzer));
    if (matrix) setup.push(hardwareCall("configureMatrix", matrix.pin, bool(matrix.serpentine)));
    const i2c = program.esp32Peripherals?.homebitI2c;
    if (i2c) setup.push(hardwareCall("configureHomebit", i2c.sda, i2c.scl, i2c.lcdAddress));
    startup.unshift(...setup.map((line) => (python ? "" : "  ") + line + end));
    const handlers = new Map<string, string[]>();
    for (const event of deviceHandlers) {
      const check = hardwareCall("pollEvent", JSON.stringify(event.trigger));
      handlers.set(check, [...handlers.get(check) ?? [], ...lines(event.body, loopDepth + 1)]);
    }
    for (const event of program.events ?? []) {
      const source = event.kit ? JSON.stringify(event.kit.fields.PIN) : '"rover"';
      const check = hardwareCall("pollInfrared", source);
      const assign = `${"  ".repeat(loopDepth + 1)}${event.variable} = ${hardwareCall("infraredCode", source)}${end}`;
      handlers.set(check, [...handlers.get(check) ?? [], assign, ...lines(event.body, loopDepth + 1)]);
    }
    for (const [check, actions] of handlers) {
      const indent = "  ".repeat(loopDepth);
      dispatch.push(indent + condition(check), ...actions);
      if (!python) dispatch.push(indent + "}");
    }
  } else if (program.events?.length) {
    for (const event of program.events) {
      if (!homebit || event.kit?.type !== "kido_homebit_ir_event") {
        throw new ProgramError("Sự kiện HOME:BIT trên ESP32 cần nạp bằng ESP-IDF hoặc PlatformIO.", event.blockId);
      }
      homebit.receiver({ ...event.kit, values: {}, blockId: event.blockId });
    }
    receivedIr = "_kido_home_code";
    lessonFunctions.push("  void khi_nhan_hong_ngoai(int _kido_home_code) {");
    for (const event of program.events) lessonFunctions.push(`    ${event.variable} = _kido_home_code;`, ...lines(event.body, 2));
    lessonFunctions.push("  }", "");
    receivedIr = undefined;
    addLessonStep("doc_hong_ngoai", [
      "    if (const int _kido_home_code = _kido_home_ir.get(); _kido_home_code >= 0) {",
      "      _kido_home_ir.clear();",
      "      khi_nhan_hong_ngoai(_kido_home_code);",
      "    }",
    ]);
  }
  const connections: string[] = [];
  const messages: string[] = [];
  const buttonHandlers = { a: [] as string[], b: [] as string[] };
  for (const event of preview ? [] : deviceHandlers) {
    if (event.trigger === "buttonA" || event.trigger === "buttonB") {
      requireButtons(event);
      buttonHandlers[event.trigger === "buttonA" ? "a" : "b"].push(...lines(event.body, 3));
      continue;
    }
    requireBleFirmware(event);
    deviceEvent = event;
    if (event.trigger === "connected" || event.trigger === "disconnected") {
      connections.push(`      if (${event.trigger === "connected" ? "" : "!"}_kido_connected) {`, ...lines(event.body, 4), "      }");
    } else {
      const type = event.trigger === "string" ? "text" : event.trigger === "name_value" ? "pair" : "number";
      messages.push(`    if (_kido_packet.type == KidoBleValue::${type}) {`, ...lines(event.body, 3), "    }");
    }
  }
  deviceEvent = undefined;
  if (usesButtons) {
    const pollButtons: string[] = [];
    for (const button of ["a", "b"] as const) {
      const actions = buttonHandlers[button];
      if (actions.length) pollButtons.push(`    if (_kido_button_${button}.take_press()) {`, ...actions, "    }");
      else pollButtons.push(`    _kido_button_${button}.poll();`);
    }
    addLessonStep("doc_nut_bam", pollButtons);
  }
  if (connections.length) addLessonStep("xu_ly_ket_noi_bluetooth", [
    "    const bool _kido_connected = kido_ble_connected();",
    "    if (_kido_previous_connection != _kido_connected) {",
    "      _kido_previous_connection = _kido_connected;", ...connections, "    }",
  ]);
  if (messages.length) {
    if (legacyBleReceive) throw new ProgramError("Dùng một kiểu nhận Bluetooth trong cùng chương trình. Hãy chọn khối sự kiện mới hoặc khối nhận cũ.");
    lessonFunctions.push("  void khi_nhan_bluetooth(const KidoBleValue& _kido_packet) {", ...messages, "  }", "");
    addLessonStep("doc_bluetooth", [
      "    if (KidoBleMessage _kido_message{}; kido_ble_receive(_kido_message)) {",
      "      khi_nhan_bluetooth(kido_ble_value(_kido_message.text()));",
      "    }",
    ]);
  }
  const comment = python ? "#" : "//";
  const requiresAdapter = preview?.requiresAdapter;
  const detachedCode = preview?.detached.length ? [
    "", `${comment} Khối chưa gắn vào chương trình`,
    ...preview.detached.flatMap((block) => {
      const snippet = "statements" in block ? lines(block.statements, 0)
        : ["expression" in block ? expression(block.expression)
          : `${cpp ? "{" : "["}${block.list.map((item) => expression(item)).join(", ")}${cpp ? "}" : "]"}`];
      return snippet.map((line) => `${comment} ${line}`);
    }),
  ] : [];
  if (preview) preview.requiresAdapter = requiresAdapter ?? false;
  if (preview?.nativeSource !== undefined) return [preview.nativeSource.trimEnd(), ...detachedCode, ""].join("\n");
  const adapterNote = requiresAdapter ? [`${comment} Cần triển khai API phần cứng Kido cho thiết bị của bạn.`] : [];
  const hasLoop = program.forever.length > 0 || dispatch.length > 0;
  const clockSetup = !usesClock ? [] : python
    ? ["from time import ticks_ms, ticks_diff", "_kido_started = _kido_timer = ticks_ms()"]
    : cpp ? [`  [[maybe_unused]] const auto _kido_started = ${now};`, "  [[maybe_unused]] auto _kido_timer = _kido_started;"]
      : ["  const _kido_started = performance.now();", "  let _kido_timer = _kido_started;"];
  const rgbSetup = !usesRgb ? [] : python
    ? ["def _kido_rgb(r, g, b):", "  r, g, b = [int(max(0, min(255, c))) for c in (r, g, b)]", "  return r * 65536 + g * 256 + b"]
    : cpp ? ["double _kido_rgb(double r, double g, double b) {",
      "  const auto channel = [](double v) { return static_cast<int>(fmax(0, fmin(255, v))); };",
      "  return channel(r) * 65536 + channel(g) * 256 + channel(b);", "}"]
      : ["  function _kido_rgb(r, g, b) {", "    const channel = (v) => Math.trunc(Math.max(0, Math.min(255, v)));",
        "    return channel(r) * 65536 + channel(g) * 256 + channel(b);", "  }"];
  const tempoSetup = !usesMusicTempo ? [] : python ? ["_kido_ticks = 4", "_kido_bpm = 120"]
    : cpp ? ["[[maybe_unused]] static int _kido_ticks = 4, _kido_bpm = 120;"] : ["  let _kido_ticks = 4, _kido_bpm = 120;"];
  const textSetup = usesTextLength && cpp ? [
    "double _kido_text_length(std::string_view value) {",
    "  int count = 0;",
    "  for (unsigned char byte : value) if ((byte & 0xc0) != 0x80) ++count;",
    "  return count;",
    "}",
  ] : [];
  const matrixSetup = usesMatrixFont ? [
    "static uint16_t _kido_glyph(char letter) {",
    "  if (letter >= 'a' && letter <= 'z') letter -= 'a' - 'A';",
    "  switch (letter) {",
    ...Object.entries(matrixFont).map(([letter, glyph]) => `    case '${letter}': return ${glyph};`),
    `    default: return ${matrixFont["?"]};`, "  }", "}",
  ] : [];

  if (python) return [
    preview ? "# Kido Code · MicroPython" : "# Kido Code · MicroPython ESP32", ...adapterNote,
    ...(!preview ? ["from machine import ADC, PWM, Pin"] : preview.requiresAdapter ? ["import kido_hardware as kido"] : []),
    "from time import sleep_ms", ...(usesRounding ? ["import math as _kido_math"] : []), "",
    ...(!preview ? [
    "def light_percent():", "  return ADC(Pin(" + sensorPin + ")).read_u16() * 100 / 65535", "",
    "_pwm = {}", "def pwm_output(pin, frequency):", "  if pin not in _pwm:", "    _pwm[pin] = PWM(Pin(pin))",
    "  channel = _pwm[pin]", "  if channel.freq() != frequency:", "    channel.freq(frequency)", "  return channel", "",
    "def write_pwm(pin, value):", "  pwm_output(pin, 1000).duty_u16(int(max(0, min(100, value)) * 65535 / 100))", "",
    "def write_servo(pin, value):", "  pwm_output(pin, 50).duty_u16(int((0.5 + max(0, min(180, value)) / 90) * 65535 / 20))", "",
    ] : []),
    ...variables.map((name) => name + " = 0"), ...clockSetup, ...rgbSetup, ...tempoSetup, "",
    ...(usb ? [...usbPythonSetup, "try:", ...startup,
      ...(program.forever.length ? ["  while _kido_remaining() > 0:", ...forever, "    _kido_wait(1)"] : []),
      "finally:", "  _kido_cleanup()"] : [...startup, "",
      ...(hasLoop ? ["while True:", ...dispatch, ...forever, "  sleep_ms(1)"] : [])]), ...detachedCode, "",
  ].join("\n");

  if (idf && !isYolobit(board)) {
    const devices: string[] = [];
    const initialize: string[] = [];
    if (usesBle && !program.startup.some((node) => node.kind === "bleStart")) initialize.push("    kido_ble_start();");
    if (usesButtons && buttons) {
      devices.push(`  KidoButton<${buttons.a}> _kido_button_a;`, `  KidoButton<${buttons.b}> _kido_button_b;`);
      initialize.push("    _kido_button_a.begin();", "    _kido_button_b.begin();");
    }
    if (usesMatrix && matrix) {
      devices.push(`  KidoMatrix<${matrix.pin}, ${matrix.serpentine}> _kido_matrix;`);
      initialize.push('    if (!_kido_matrix.begin()) { kido_log(std::string_view("Khong khoi tao duoc ma tran WS2812")); return false; }');
    }
    if (homebit) {
      const setup = homebit.setup();
      devices.push(...setup.devices);
      initialize.push(...setup.initialize);
    }
    if (program.forever.length) addLessonStep("lap_mai", forever);

    return [
      "// Kido Code · ESP-IDF", "// Thư viện", '#include "kido_idf_program.hpp"', ...(usesClock ? ['#include "esp_timer.h"'] : []),
      ...(usesIchi ? ['#include "kido_ichi_iot.hpp"', "#ifndef CONFIG_MQTT_PROTOCOL_5",
        '#error "Ichi IoT requires CONFIG_MQTT_PROTOCOL_5; regenerate sdkconfig with the current firmware defaults"', "#endif"] : []),
      "#include <string>", ...(usesTextLength ? ["#include <string_view>"] : []), ...(usesMatrix ? ['#include "kido_matrix.hpp"'] : []),
      ...(homebit?.used ? ['#include "kido_homebit.hpp"'] : []), "",
      `#if !defined(CONFIG_IDF_TARGET_${idfTargets[board].toUpperCase()})`,
      `#error Select ESP-IDF target ${idfTargets[board]} for this Blockly project`, "#endif", "",
      "// Hàm chức năng", ...textSetup, ...matrixSetup, ...rgbSetup, ...tempoSetup,
      "namespace {", "struct BaiHoc {",
      ...variables.map((name) => `  double ${name} = 0;`),
      ...(usesClock ? [`  const int64_t _kido_started = ${now};`, "  int64_t _kido_timer = _kido_started;"] : []),
      ...(connections.length ? ["  bool _kido_previous_connection = false;"] : []), ...devices, "",
      ...(initialize.length ? ["  bool khoi_tao_phan_cung() {", ...initialize, "    return true;", "  }", ""] : []),
      ...(startup.length ? ["  void khi_bat_dau() {", ...startup, "  }", ""] : []),
      ...lessonFunctions, "};", "}", "",
      "// Chương trình chính", "void kido_run_program() {", "  [[maybe_unused]] BaiHoc bai_hoc;",
      ...(initialize.length ? ["  if (!bai_hoc.khoi_tao_phan_cung()) return;"] : []),
      ...(startup.length ? ["  bai_hoc.khi_bat_dau();"] : []),
      ...(lessonSteps.length ? ["  while (kido_live::persistent_enabled()) {", ...lessonSteps, "    kido_delay(1);", "  }"] : []),
      "}", "",
    ].join("\n");
  }

  if (cpp) return [
    preview ? "// Kido Code · Arduino" : "// Kido Code · Arduino ESP32 (core 3.x)", ...adapterNote,
    "#include <Arduino.h>", ...(preview?.requiresAdapter ? ['#include "kido_hardware.hpp"'] : []),
    ...(usesTextLength ? ["#include <string_view>"] : []), ...textSetup, "",
    ...(!preview ? [
    "double lightPercent() { return analogRead(" + sensorPin + ") * 100.0 / 4095; }",
    "void pwmOutput(int pin, int frequency, int bits, uint32_t duty) {",
    "  static int frequencies[49] = {};", "  if (frequencies[pin] != frequency) {",
    "    if (frequencies[pin]) ledcDetach(pin);", "    if (!ledcAttach(pin, frequency, bits)) return;",
    "    frequencies[pin] = frequency;", "  }", "  ledcWrite(pin, duty);", "}",
    "void pwm(int pin, double value) { pwmOutput(pin, 1000, 8, constrain(value, 0.0, 100.0) * 255 / 100); }",
    "void servo(int pin, double value) { pwmOutput(pin, 50, 14, (0.5 + constrain(value, 0.0, 180.0) / 90) * 16383 / 20); }", "",
    ] : []),
    ...variables.map((name) => "double " + name + " = 0;"), ...rgbSetup, ...tempoSetup, "",
    ...(usesClock ? ["unsigned long _kido_started, _kido_timer;"] : []),
    "void setup() {", "  Serial.begin(115200);", ...(usesClock ? ["  _kido_started = _kido_timer = millis();"] : []), ...startup, "}", "",
    "void loop() {", ...dispatch, ...forever, "  delay(1);", "}", ...detachedCode, "",
  ].join("\n");

  return [
    "// Kido Code · JavaScript (API studio)", ...adapterNote, "export async function run(studio) {",
    ...variables.map((name) => "  let " + name + " = 0;"), ...clockSetup, ...rgbSetup, ...tempoSetup, ...startup,
    ...(hasLoop ? ["  while (studio.running()) {", ...dispatch, ...forever, "    await studio.delay(1);", "  }"] : []),
    "}", ...detachedCode, "",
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
