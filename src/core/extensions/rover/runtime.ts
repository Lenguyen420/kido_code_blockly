import { ProgramError, type Expr, type Statement } from "@/core/ir/program";

type Actuator = Extract<Statement, { kind: "roverMove" | "roverServo" | "roverRgb" | "roverStop" }>;
type Sensor = Extract<Expr, { kind: "roverDistance" | "roverLine" }>;
const moveLabels = { forward: "tiến", backward: "lùi", turn_left: "rẽ trái", turn_right: "rẽ phải" };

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
        case "roverRgb": log("Rover mô phỏng: LED RGB " + (node.index || "tất cả") + " → " + node.color + "."); break;
        case "roverStop": stop(); break;
      }
    },
    read(node: Sensor): never {
      throw new ProgramError("Hãy kết nối Rover thật để đọc cảm biến.", node.blockId);
    },
    finish() { if (moving) stop(); },
  };
}
