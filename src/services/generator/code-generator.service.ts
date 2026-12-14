import { workspaceToProgram } from "@/core/blockly/translate";
import { generateCode, generateEspIdfProgram } from "@/core/generators/generate";
import type { BoardId, JsonObject, TextLanguage } from "@/types/studio";

export { workspaceToProgram };

export function generateWorkspaceCode(workspace: JsonObject, language: TextLanguage, board: BoardId) {
  return generateCode(workspaceToProgram(workspace), language, board);
}

export function exportWorkspaceFirmwareSource(workspace: JsonObject, board: BoardId) {
  return generateEspIdfProgram(workspaceToProgram(workspace), board);
}
