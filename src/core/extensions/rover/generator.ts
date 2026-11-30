import { workspaceToProgram } from "@/core/blockly/translate";
import { isSupportedWorkspace } from "@/core/blockly/workspace-schema";
import { compareOps, ProgramError, type Expr, type Statement } from "@/core/ir/program";
import type { JsonObject } from "@/types/studio";
import { roverImport, roverStop, type RoverCapability } from "./adapter";

function wrap(body: string[]) {
  return [
    "import time", roverImport, "", roverStop, "", "try:",
    ...(body.length ? body : ["pass"]).map((line) => "    " + line),
    "finally:", "    " + roverStop, "",
  ].join("\n");
}

export const firstMotorTest = wrap(["rover.forward(30)", "time.sleep_ms(1000)"]);

export function generateRoverProgram(workspace: JsonObject) {
  if (!isSupportedWorkspace(workspace)) throw new ProgramError("Workspace Blockly không hợp lệ.");
  const program = workspaceToProgram(workspace, true);
  let duration = 0;
  let operations = 0;
  let outputBytes = 0;
  let moves = false;
  const encoder = new TextEncoder();
  const required = new Set<RoverCapability>();

  function expression(node: Expr): string {
    switch (node.kind) {
      case "number": return String(node.value);
      case "boolean": return node.value ? "True" : "False";
      case "text":
        if ([...node.value].some((character) => character < " ")) {
          throw new ProgramError("Nhật ký Rover cần một dòng văn bản thường.", node.blockId);
        }
        return JSON.stringify(node.value);
      case "roverDistance":
        required.add("distance_cm");
        return "rover.ultrasonic.distance_cm()";
      case "roverLine":
        required.add("read_line_sensors");
        return "(rover.read_line_sensors(" + node.index + ") == 1)";
      case "not": return "(not " + expression(node.operand) + ")";
      case "logic": return "(" + expression(node.left) + (node.op === "AND" ? " and " : " or ") + expression(node.right) + ")";
      case "compare": {
        const op = compareOps[node.op as keyof typeof compareOps];
        return "(" + expression(node.left) + " " + op + " " + expression(node.right) + ")";
      }
      default: throw new ProgramError("Rover chưa hỗ trợ biểu thức này.", node.blockId);
    }
  }

  const indent = (body: string[]) => (body.length ? body : ["pass"]).map((line) => "    " + line);
  function lines(nodes: Statement[], times: number, depth: number): string[] {
    return nodes.flatMap((node) => {
      operations += times;
      if (operations > 1000 || depth > 8) {
        throw new ProgramError("Chương trình Rover có quá nhiều thao tác hoặc vòng lặp lồng nhau.", node.blockId);
      }
      switch (node.kind) {
        case "roverMove": {
          moves ||= times > 0;
          if (node.direction !== "forward") required.add(node.direction);
          const move = "rover." + node.direction + "(" + node.speed + ")";
          if (node.ms === undefined) return [move];
          duration += node.ms * times;
          return [move, "time.sleep_ms(" + node.ms + ")", roverStop];
        }
        case "roverServo":
          required.add("servo_write");
          return ["rover.servo_write(" + node.port + ", " + node.angle + ")"];
        case "roverRgb": {
          required.add("show_rgb_led");
          const color = [1, 3, 5].map((offset) => Number.parseInt(node.color.slice(offset, offset + 2), 16));
          return ["rover.show_rgb_led(" + node.index + ", (" + color.join(", ") + "))"];
        }
        case "roverStop": return [roverStop];
        case "delay": {
          const ms = node.value.kind === "number" ? node.value.value : NaN;
          if (!Number.isInteger(ms) || ms < 0 || ms > 60_000) {
            throw new ProgramError("Thời gian chờ phải là số nguyên từ 0 đến 60.000 ms.", node.blockId);
          }
          duration += ms * times;
          return ["time.sleep_ms(" + ms + ")"];
        }
        case "repeat": {
          const count = node.value.kind === "number" ? node.value.value : NaN;
          if (!Number.isInteger(count) || count < 0 || count > 100) {
            throw new ProgramError("Số lần lặp của Rover phải là số nguyên từ 0 đến 100.", node.blockId);
          }
          const nested = lines(node.body, times * count, depth + 1);
          return ["for _ in range(" + count + "):", ...indent(nested)];
        }
        case "log": {
          const value = expression(node.value);
          outputBytes += (node.value.kind === "text" ? encoder.encode(node.value.value).length + 2 : 48) * times;
          if (outputBytes > 8192) throw new ProgramError("Nhật ký Rover vượt quá 8 KB.", node.blockId);
          return ["print(" + value + ")"];
        }
        case "if": {
          const test = expression(node.test);
          const yes = lines(node.then, times, depth + 1);
          const no = lines(node.otherwise, times, depth + 1);
          return ["if " + test + ":", ...indent(yes), ...(no.length ? ["else:", ...indent(no)] : [])];
        }
        default: throw new ProgramError("Rover chưa hỗ trợ khối này.", node.blockId);
      }
    });
  }
  const body = lines(program.startup, 1, 0);
  if (duration > 60_000) throw new ProgramError("Tổng thời gian chờ và di chuyển theo thời gian tối đa là 60 giây.");
  return { program, source: wrap(body), required: [...required], moves, empty: !body.length };
}
