import type { BlockGroup } from "./theme";
import type * as Blockly from "blockly";

export const standardBlockTypes = [
  "math_number", "logic_boolean", "text", "math_arithmetic", "logic_compare",
  "logic_operation", "logic_negate", "controls_repeat_ext", "controls_if",
  "lists_create_with", "math_modulo", "math_round", "text_length", "text_isEmpty",
] as const;

export const toolboxBlock = (type: string, inputs?: Blockly.utils.toolbox.BlockInfo["inputs"], extraState?: object) =>
  ({ kind: "block", type, inputs, extraState });
const shadow = (type: string, field: string, value: string | number) => ({ shadow: { type, fields: { [field]: value } } });
export const numberShadow = (value: number) => shadow("math_number", "NUM", value);
export const booleanShadow = (value = true) => shadow("logic_boolean", "BOOL", value ? "TRUE" : "FALSE");
export const textShadow = (value: string) => shadow("text", "TEXT", value);

export function toolboxCategory<T extends Blockly.utils.toolbox.ToolboxItemInfo>(name: string, categorystyle: BlockGroup, contents: T[]) {
  return {
    kind: "category", name, categorystyle, contents,
    cssconfig: { icon: "studio-category-icon-" + categorystyle },
  };
}

export function toolboxSection(text: string, blocks: ReturnType<typeof toolboxBlock>[]): Blockly.utils.toolbox.FlyoutItemInfo[] {
  return [{ kind: "label", text, id: undefined }, ...blocks];
}

export const sharedBlocks = {
  log: toolboxBlock("kido_log", { VALUE: shadow("text", "TEXT", "Xin chào") }),
  repeat: toolboxBlock("controls_repeat_ext", { TIMES: numberShadow(3) }),
  condition: toolboxBlock("controls_if", { IF0: booleanShadow() }, { hasElse: true }),
  compare: toolboxBlock("logic_compare", { A: numberShadow(0), B: numberShadow(0) }),
};
