import { workspaceToProgram } from "@/core/blockly/translate";
import { generateCode, generateEspIdfProgram } from "@/core/generators/generate";
import { validateProgram } from "@/core/ir/program";
import type { BoardId, JsonObject, TextLanguage } from "@/types/studio";
import type { Esp32Board } from "@/types/compiler.types";

export { workspaceToProgram };

export function generateWorkspaceCode(workspace: JsonObject, language: TextLanguage, board: BoardId) {
  return generateCode(workspaceToProgram(workspace), language, board);
}

export function exportWorkspaceFirmwareSource(workspace: JsonObject, board: BoardId) {
  return generateEspIdfProgram(workspaceToProgram(workspace), board);
}

export function compileProgramSource(program: unknown, board: Esp32Board) {
  return generateEspIdfProgram(validateProgram(program), board);
}
