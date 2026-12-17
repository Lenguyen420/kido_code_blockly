export const peripheralReads = {
  buttonCount: ["number", "text"],
  touch: ["boolean", "number"],
  gesture: ["boolean", "text"],
  shake: ["boolean", "number"],
  temperature: ["number"],
  brightness: ["number"],
  acceleration: ["number", "text"],
  tempo: ["number"],
  rgb: ["number", "number", "number", "number"],
} as const;

export const peripheralCommands = {
  displayNumber: ["number"],
  displayText: ["text"],
  displayPattern: ["text"],
  pixel: ["number", "number", "number"],
  pixelOff: ["number", "number"],
  fill: ["number"],
  graph: ["number", "number"],
  brightness: ["number"],
  melody: ["text", "boolean"],
  note: ["text", "number"],
  rest: ["number"],
  tone: ["number", "number"],
  stopMusic: [],
  tempo: ["number", "number"],
  resetMusic: [],
} as const;

export const melodyNames = ["DADADADUM", "ENTERTAINER", "PRELUDE", "ODE", "NYAN", "BIRTHDAY", "BA_DING", "JUMP_UP", "JUMP_DOWN"] as const;
export const noteNames = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
export const gestureNames = ["shake", "up", "down", "left", "right", "face up", "face down", "freefall"] as const;
export const matrixPalette = [0, 0xff0000, 0xff8000, 0xffff00, 0x00ff00, 0x0000ff, 0x4b0082, 0x800080, 0xffffff];
export const matrixImages = {
  HAPPY: "00000:08080:00000:80008:08880",
  SAD: "00000:08080:00000:08880:80008",
  HEART: "01010:11111:11111:01110:00100",
};
export const matrixPattern = /^(?:[0-8]{5}:){4}[0-8]{5}$/;
export const musicNote = /^[A-G]#?[2-7]$/;
