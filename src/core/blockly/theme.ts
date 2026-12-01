import * as Blockly from "blockly";

const palette = {
  program: ["#1167B2", "#0A5190", "#083C6C"],
  loops: ["#007F73", "#006F65", "#005B53"],
  text: ["#A02F84", "#87206E", "#731957"],
  input: ["#547223", "#43621A", "#344D13"],
  logic: ["#137248", "#0B603B", "#084C2D"],
  math: ["#7541CB", "#5F31AA", "#4F248F"],
  variables: ["#B72660", "#9F1D51", "#81133F"],
  gpio: ["#086F91", "#055A78", "#06475E"],
  signals: ["#AD530A", "#904207", "#743407"],
  drive: ["#C12F3B", "#A5202E", "#861B26"],
  network: ["#5848C7", "#4737A7", "#392B86"],
} as const;

export type BlockGroup = keyof typeof palette;
const groups = Object.keys(palette) as BlockGroup[];
const blockStyles = Object.fromEntries(groups.map((name) => {
  const [colourPrimary, colourSecondary, colourTertiary] = palette[name];
  return [name, { colourPrimary, colourSecondary, colourTertiary }];
}));
export const blocklyCategoryColors = Object.fromEntries(groups.map((group) => ["--blockly-" + group, palette[group][0]]));

const categoryStyles = Object.fromEntries(groups.map((name) => [name, { colour: palette[name][0] }]));

Object.assign(blockStyles, {
  math_blocks: blockStyles.math,
  logic_blocks: blockStyles.logic,
  loop_blocks: blockStyles.loops,
  text_blocks: blockStyles.text,
});

const styles = {
  base: Blockly.Themes.Classic,
  blockStyles,
  categoryStyles,
  fontStyle: { family: "Segoe UI, system-ui, sans-serif", weight: "700", size: 14 },
};

export const lightBlocklyTheme = Blockly.Theme.defineTheme("kido-light", {
  ...styles,
  name: "kido-light",
  componentStyles: {
    workspaceBackgroundColour: "#f3f8fc", toolboxBackgroundColour: "#fff", toolboxForegroundColour: "#102342",
    flyoutBackgroundColour: "#e8f2fa", flyoutForegroundColour: "#102342", flyoutOpacity: 1, scrollbarColour: "#7799b5",
  },
});

export const darkBlocklyTheme = Blockly.Theme.defineTheme("kido-dark", {
  ...styles,
  name: "kido-dark",
  componentStyles: {
    workspaceBackgroundColour: "#08182e", toolboxBackgroundColour: "#10253f", toolboxForegroundColour: "#edf7ff",
    flyoutBackgroundColour: "#1a3553", flyoutForegroundColour: "#edf7ff", flyoutOpacity: 0.98, scrollbarColour: "#638bab",
  },
});
