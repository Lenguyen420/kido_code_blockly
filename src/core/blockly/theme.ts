import * as Blockly from "blockly";

const palette = {
  program: ["#227CD1", "#1869BA", "#145599"],
  input: ["#B417B7", "#98129C", "#7E0E82"],
  music: ["#CD352C", "#B52B23", "#96231D"],
  led: ["#603391", "#50277D", "#42206B"],
  bluetooth: ["#C31680", "#A8106E", "#8B0C5A"],
  ichiIot: ["#009B72", "#007E5D", "#006448"],
  loops: ["#338534", "#28722A", "#205C23"],
  logic: ["#3773A8", "#2D6395", "#25517D"],
  variables: ["#A65E00", "#8C5000", "#734100"],
  math: ["#4256B6", "#36499E", "#2C3D88"],
  text: ["#237F68", "#1C6E59", "#175A49"],
  gpio: ["#086F91", "#055A78", "#06475E"],
  signals: ["#AD530A", "#904207", "#743407"],
  homebit: ["#B85F09", "#A25104", "#793D08"],
  drive: ["#C12F3B", "#A5202E", "#861B26"],
  network: ["#5848C7", "#4737A7", "#392B86"],
} as const;

export type BlockGroup = keyof typeof palette;
const groups = Object.keys(palette) as BlockGroup[];
const blockStyles = Object.fromEntries(groups.map((name) => {
  const [colourPrimary, colourSecondary, colourTertiary] = palette[name];
  return [name, { colourPrimary, colourSecondary, colourTertiary }];
}));
const categoryAccents: Partial<Record<BlockGroup, string>> = {
  program: "#238DF3", input: "#CE07CA", music: "#E63127", led: "#60318F",
  bluetooth: "#E0008A", loops: "#42B641", logic: "#407EB2", variables: "#F8A006",
  math: "#4355B2", text: "#3FBA95", homebit: "#D67517",
};
export const blocklyCategoryColors = Object.fromEntries(groups.map((group) => [
  "--blockly-" + group, categoryAccents[group] ?? palette[group][0],
]));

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
