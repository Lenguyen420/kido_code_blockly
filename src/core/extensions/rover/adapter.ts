import type { MicroPythonRepl, ReplResult } from "@/core/micropython/repl";

export const roverImport = "from rover import *";
export const roverStop = "rover.stop()";

// OhStem's rover.py and definition.js, commit 87851fccc9fe8ee5e94b3214043d8abbcf78610b.
export const roverCapabilityLabels = {
  backward: "đi lùi", turn_left: "rẽ trái", turn_right: "rẽ phải",
  servo_write: "servo", show_rgb_led: "LED RGB", distance_cm: "cảm biến khoảng cách",
  read_line_sensors: "cảm biến dò đường",
} as const;
export type RoverCapability = keyof typeof roverCapabilityLabels;
const actuatorMethods = ["backward", "turn_left", "turn_right", "servo_write", "show_rgb_led"] as const;
const capabilities = [...actuatorMethods, "distance_cm", "read_line_sensors"] as const;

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
      "print(" + JSON.stringify(token) + ")",
      "",
    ].join("\n"), 5000);
    return readRoverCapabilities(result, token);
  } catch (error) {
    throw new Error("Kiểm tra thư viện Rover thất bại. " + (error instanceof Error ? error.message : String(error)), { cause: error });
  }
}
