import type { BlockGroup } from "./theme";

export const standardBlockTypes = [
  "math_number", "logic_boolean", "text", "math_arithmetic", "logic_compare",
  "logic_operation", "logic_negate", "controls_repeat_ext", "controls_if",
] as const;

export const toolboxBlock = (type: string, inputs?: object, extraState?: object) => ({ kind: "block", type, inputs, extraState });
const shadow = (type: string, field: string, value: string | number) => ({ shadow: { type, fields: { [field]: value } } });
export const numberShadow = (value: number) => shadow("math_number", "NUM", value);
export const booleanShadow = (value = true) => shadow("logic_boolean", "BOOL", value ? "TRUE" : "FALSE");

export function toolboxCategory(name: string, categorystyle: BlockGroup, contents: ReturnType<typeof toolboxBlock>[]) {
  return {
    kind: "category", name, categorystyle, contents,
    cssconfig: { icon: "studio-category-icon-" + categorystyle },
  };
}

export const sharedBlocks = {
  log: toolboxBlock("kido_log", { VALUE: shadow("text", "TEXT", "Xin chào") }),
  repeat: toolboxBlock("controls_repeat_ext", { TIMES: numberShadow(3) }),
  condition: toolboxBlock("controls_if", { IF0: booleanShadow() }, { hasElse: true }),
  compare: toolboxBlock("logic_compare", { A: numberShadow(0), B: numberShadow(0) }),
};
