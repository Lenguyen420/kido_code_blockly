import type { MicroPythonRepl, ReplResult } from "@/core/micropython/repl";

export const roverImport = "from rover import *";
export const roverStop = "rover.stop()";

// OhStem's rover.py and definition.js, commit 87851fccc9fe8ee5e94b3214043d8abbcf78610b.
export const roverCapabilityLabels = {
  backward: "đi lùi", turn_left: "rẽ trái", turn_right: "rẽ phải",
  servo_write: "servo", show_rgb_led: "LED RGB", distance_cm: "cảm biến khoảng cách",
  read_line_sensors: "cảm biến dò đường", set_wheel_speed: "tốc độ từng bánh",
  show_led: "đèn trắng", read_line_pattern: "mẫu bốn mắt dò đường",
  speed_ratio: "cài tỉ lệ tốc độ", save_speed_ratio: "lưu tỉ lệ tốc độ",
  servo360_write: "servo 360°", ir_receiver: "điều khiển hồng ngoại",
} as const;
export type RoverCapability = keyof typeof roverCapabilityLabels;
const actuatorMethods = ["backward", "turn_left", "turn_right", "servo_write", "show_rgb_led", "set_wheel_speed", "speed_ratio", "save_speed_ratio", "servo360_write"] as const;
const capabilities = [...actuatorMethods, "distance_cm", "read_line_sensors", "show_led", "read_line_pattern", "ir_receiver"] as const;

export function missingRoverApis(required: readonly RoverCapability[], verified: readonly RoverCapability[]) {
  return required.filter((method) => !verified.includes(method)).map((method) => roverCapabilityLabels[method]);
}

export function readRoverCapabilities(result: ReplResult, marker: string): RoverCapability[] {
  requireDeviceOutput(result, marker);
  const lines = result.stdout.split(/\r?\n/);
  return capabilities.filter((method) => lines.includes(marker + ":" + method));
}

export function requireDeviceOutput({ stdout, stderr }: ReplResult, marker: string) {
  if (stderr.trim()) throw new Error(stderr.trim());
  if (!stdout.split(/\r?\n/).includes(marker)) throw new Error("Thiết bị chưa gửi xác nhận " + marker + ".");
}

export async function verifyRover(repl: Pick<MicroPythonRepl, "enter" | "execute">) {
  try {
    await repl.enter();
    requireDeviceOutput(await repl.execute('print("KIDO_OK")\n', 4000), "KIDO_OK");
  } catch (error) {
    throw new Error("Chưa xác minh được Raw REPL MicroPython. Kiểm tra baud và phản hồi trong Serial Monitor."
      + (error instanceof Error && error.name !== "TimeoutError" ? "\n" + error.message : ""), { cause: error });
  }
  try {
    const token = "KIDO_ROVER_" + crypto.randomUUID();
    const emit = (method: RoverCapability) => "print(" + JSON.stringify(token + ":" + method) + ")";
    // Actuator probes only inspect methods. Sensor probes perform reads to check the API result.
    const result = await repl.execute([
      "import time",
      roverImport,
      "assert callable(rover.forward) and callable(rover.stop) and callable(time.sleep_ms)",
      ...actuatorMethods.flatMap((method) => [
        "if callable(getattr(rover, " + JSON.stringify(method) + ", None)):",
        "    " + emit(method),
      ]),
      "if getattr(rover, 'pcf', None) is not None and callable(getattr(rover, 'show_led', None)):",
      "    " + emit("show_led"),
      "if all(callable(getattr(globals().get('rover_ir_rx'), name, None)) for name in ('start', 'stop', 'get_code', 'clear_code')):",
      "    " + emit("ir_receiver"),
      "try:",
      "    distance = rover.ultrasonic.distance_cm()",
      "    if isinstance(distance, (int, float)) and distance >= 0 and distance < float('inf'):",
      "        " + emit("distance_cm"),
      "except Exception as error:",
      "    print('distance_cm:', error)",
      "try:",
      "    if getattr(rover, 'pcf', None) is not None and rover.read_line_sensors(1) in (0, 1):",
      "        " + emit("read_line_sensors"),
      "except Exception as error:",
      "    print('read_line_sensors:', error)",
      "try:",
      "    if getattr(rover, 'pcf', None) is not None:",
      "        pattern = rover.read_line_sensors()",
      "        if isinstance(pattern, tuple) and len(pattern) == 4 and all(bit in (0, 1) for bit in pattern):",
      "            " + emit("read_line_pattern"),
      "except Exception as error:",
      "    print('read_line_pattern:', error)",
      "print(" + JSON.stringify(token) + ")",
      "",
    ].join("\n"), 5000);
    return readRoverCapabilities(result, token);
  } catch (error) {
    throw new Error("Kiểm tra thư viện Rover thất bại. " + (error instanceof Error ? error.message : String(error)), { cause: error });
  }
}
