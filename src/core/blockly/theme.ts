import * as Blockly from "blockly";

const palette = {
  program: ["#2458DD", "#1642B4", "#15378D"],
  loops: ["#196A6A", "#125556", "#103F40"],
  text: ["#8C4658", "#703446", "#572838"],
  input: ["#456C25", "#35551D", "#293E18"],
  logic: ["#08764B", "#05603C", "#06482F"],
  math: ["#7541CB", "#5F31AA", "#4F248F"],
  variables: ["#B42970", "#921B59", "#751445"],
  gpio: ["#086F91", "#055A78", "#06475E"],
  signals: ["#A5480F", "#83360B", "#692B08"],
  drive: ["#B93844", "#9B2835", "#781E2A"],
  network: ["#5848C7", "#4737A7", "#392B86"],
} as const;

export type BlockGroup = keyof typeof palette;
const groups = Object.keys(palette) as BlockGroup[];
const blockStyles = Object.fromEntries(groups.map((name) => {
  const [colourPrimary, colourSecondary, colourTertiary] = palette[name];
  return [name, { colourPrimary, colourSecondary, colourTertiary }];
}));
const categoryStyles = Object.fromEntries(groups.map((name) => [name, { colour: palette[name][0] }]));

const styles = {
  base: Blockly.Themes.Classic,
  blockStyles,
  categoryStyles,
  fontStyle: { family: "Segoe UI, system-ui, sans-serif", weight: "600", size: 12 },
};

export const lightBlocklyTheme = Blockly.Theme.defineTheme("kido-light", {
  ...styles,
  name: "kido-light",
  componentStyles: {
    workspaceBackgroundColour: "#f7faff", toolboxBackgroundColour: "#edf3fd", toolboxForegroundColour: "#183157",
    flyoutBackgroundColour: "#e4edfb", flyoutForegroundColour: "#183157", flyoutOpacity: 0.98, scrollbarColour: "#8297ba",
  },
});

export const darkBlocklyTheme = Blockly.Theme.defineTheme("kido-dark", {
  ...styles,
  name: "kido-dark",
  componentStyles: {
    workspaceBackgroundColour: "#101a2e", toolboxBackgroundColour: "#172641", toolboxForegroundColour: "#e6efff",
    flyoutBackgroundColour: "#203354", flyoutForegroundColour: "#e6efff", flyoutOpacity: 0.98, scrollbarColour: "#748ab0",
  },
});
