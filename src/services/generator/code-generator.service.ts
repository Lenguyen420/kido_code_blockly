import { hasIchiIoTBlocks, workspaceToCodePreview, workspaceToFirmwareProgram, workspaceToProgram } from "@/core/blockly/translate";
import type { IchiBlockStream } from "@/core/blockly/ichi-iot-fields";
import { importArduinoCpp } from "@/core/blockly/import-cpp";
import { generateCode, generateCodePreview, generateEspIdfProgram } from "@/core/generators/generate";
import { isYolobit } from "@/core/boards/yolobit";
import { emitYolobitProgram } from "@/core/extensions/rover/generator";
import { ProgramError } from "@/core/ir/program";
import type { BoardId, JsonObject, TextLanguage } from "@/types/studio";

export { workspaceToFirmwareProgram, workspaceToProgram };

export function generateWorkspaceCode(workspace: JsonObject, language: TextLanguage, board: BoardId, streams?: readonly IchiBlockStream[]) {
  return getWorkspaceCodePreview(workspace, language, board, streams).source;
}

export function getWorkspaceCodePreview(workspace: JsonObject, language: TextLanguage, board: BoardId, streams?: readonly IchiBlockStream[]) {
  if (language === "cpp" && hasIchiIoTBlocks(workspace)) {
    return { source: exportWorkspaceFirmwareSource(workspace, board, streams), requiresAdapter: false };
  }
  const yolo = isYolobit(board);
  const { program, detached } = workspaceToCodePreview(workspace, yolo);
  let nativeSource: string | undefined;
  if (!program.esp32Peripherals) {
    try {
      if (!yolo) nativeSource = generateCode(program, language, board);
      else if (language === "python") {
        nativeSource = emitYolobitProgram(program, { legacyRover: board === "yolobit-rover", persistent: true }).source;
      }
    } catch (error) {
      if (!(error instanceof ProgramError)) throw error;
    }
  }
  if (nativeSource === undefined && !yolo && language === "cpp" &&
      (program.forever.length || program.startup.length || program.events?.length || program.deviceEvents?.length)) {
    try { nativeSource = generateEspIdfProgram(program, board); }
    catch (error) { if (!(error instanceof ProgramError)) throw error; }
  }
  return generateCodePreview(program, language, board, detached, nativeSource);
}

export function exportWorkspaceFirmwareSource(workspace: JsonObject, board: BoardId, streams?: readonly IchiBlockStream[]) {
  return generateEspIdfProgram(workspaceToFirmwareProgram(workspace, streams), board);
}

export function generateWorkspaceFromCpp(source: string, board: BoardId) {
  const template = generateCode({ version: 1, startup: [], forever: [] }, "cpp", board);
  return importArduinoCpp(source, template.slice(0, template.indexOf("double v1 = 0;")));
}
