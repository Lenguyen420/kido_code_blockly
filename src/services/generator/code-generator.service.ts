import { workspaceToProgram } from "@/core/blockly/translate";
import { generateCode, generateEspIdfProgram } from "@/core/generators/generate";
import { isYolobit } from "@/core/boards/yolobit";
import { generateYolobitProgram } from "@/core/extensions/rover/generator";
import { ProgramError } from "@/core/ir/program";
import type { BoardId, JsonObject, TextLanguage } from "@/types/studio";

export { workspaceToProgram };

export function generateWorkspaceCode(workspace: JsonObject, language: TextLanguage, board: BoardId) {
  if (isYolobit(board)) {
    if (language !== "python") throw new ProgramError("Yolo:Bit dùng mã MicroPython.");
    return generateYolobitProgram(workspace, { legacyRover: board === "yolobit-rover", persistent: true }).source;
  }
  return generateCode(workspaceToProgram(workspace), language, board);
}

export function exportWorkspaceFirmwareSource(workspace: JsonObject, board: BoardId) {
  return generateEspIdfProgram(workspaceToProgram(workspace), board);
}
