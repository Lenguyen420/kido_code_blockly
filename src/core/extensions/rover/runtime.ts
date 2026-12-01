import { ProgramError, type Expr, type Statement } from "@/core/ir/program";

type Actuator = Extract<Statement, { kind: "roverMove" | "roverServo" | "roverServo360" | "roverSpeedRatio" | "roverRgb" | "roverStop" | "roverWheels" | "roverWhiteLed" }>;
type Sensor = Extract<Expr, { kind: "roverDistance" | "roverLine" | "roverLineValue" | "roverLinePattern" | "roverIrReceived" }>;
const moveLabels = { forward: "tiến", backward: "lùi", turn_left: "rẽ trái", turn_right: "rẽ phải" };
const whiteLedLabels = ["cả hai", "bên trái", "bên phải"];

export function createRoverSimulation(log: (message: string) => void, wait: (ms: number) => Promise<void>) {
  let moving = false;
  function stop() {
    moving = false;
    log("Rover mô phỏng: dừng.");
  }
  return {
    async execute(node: Actuator) {
      switch (node.kind) {
        case "roverMove":
          moving = node.speed > 0;
          log("Rover mô phỏng: " + moveLabels[node.direction] + " " + node.speed + "%.");
          if (node.ms !== undefined) { await wait(node.ms); stop(); }
          break;
        case "roverServo": log("Rover mô phỏng: servo S" + node.port + " → " + node.angle + "°."); break;
        case "roverServo360": log("Rover mô phỏng: servo 360° S" + node.port + " → " + node.speed + "%."); break;
        case "roverSpeedRatio": log("Rover mô phỏng: " + (node.save ? "lưu" : "đặt") + " tỉ lệ trái " + node.left + ", phải " + node.right + "."); break;
        case "roverRgb": log("Rover mô phỏng: LED RGB " + (node.index || "tất cả") + " → " + node.color + "."); break;
        case "roverWheels":
          moving = node.left !== 0 || node.right !== 0;
          log("Rover mô phỏng: bánh trái " + node.left + "%, bánh phải " + node.right + "%.");
          break;
        case "roverWhiteLed":
          log("Rover mô phỏng: đèn trắng " + whiteLedLabels[node.index] + " → " + (node.state ? "bật" : "tắt") + ".");
          break;
        case "roverStop": stop(); break;
      }
    },
    read(node: Sensor): never {
      throw new ProgramError("Hãy kết nối Rover thật để đọc cảm biến.", node.blockId);
    },
    finish() { if (moving) stop(); },
  };
}
