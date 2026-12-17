import { ProgramError, type Expr, type Statement } from "@/core/ir/program";
import { matrixImages, matrixPalette, matrixPattern, musicNote } from "@/core/ir/peripherals";
import { matrixFont, matrixText } from "@/core/ir/matrix-font";
import type { ChannelValue } from "@/types/studio";

type Reader = Extract<Expr, { kind: "peripheralRead" }>;
type Command = Extract<Statement, { kind: "peripheralCommand" }>;
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, Math.trunc(value)));

export function createPeripheralSimulation(runtime: {
  light: () => number | Promise<number>;
  matrix?: (pixels: number[]) => void;
  tone?: (frequency: number, ms: number) => void;
}, wait: (ms: number) => Promise<void>) {
  const pixels = Array<number>(25).fill(0);
  let brightness = 100;
  let ticks = 4;
  let bpm = 120;
  const channel = (color: number, offset: number) => Math.round(((color >> offset) & 255) * brightness / 100);
  const display = () => runtime.matrix?.(pixels.map((color) => channel(color, 16) * 65536 + channel(color, 8) * 256 + channel(color, 0)));
  const play = async (frequency: number, ms: number) => {
    runtime.tone?.(frequency, ms);
    await wait(ms);
  };
  const beatMs = (length: number) => 60_000 / bpm / ticks * clamp(length, 1, 16);
  const clear = () => { pixels.fill(0); display(); };
  const showPattern = (pattern: string) => {
    const digits = pattern.replaceAll(":", "");
    for (let index = 0; index < 25; index++) pixels[index] = matrixPalette[Number(digits[index])];
    display();
  };
  const scrollText = async (text: string) => {
    pixels.fill(0);
    for (const letter of Array.from(matrixText(text)).slice(0, 32)) {
      const pattern = matrixFont[letter] ?? matrixFont["?"];
      for (let col = 0; col < 4; col++) {
        for (let row = 0; row < 5; row++) {
          const offset = row * 5;
          for (let x = 0; x < 4; x++) pixels[offset + x] = pixels[offset + x + 1];
          pixels[offset + 4] = col < 3 && (pattern & (1 << (14 - row * 3 - col))) ? 0xffffff : 0;
        }
        display();
        await wait(85);
      }
    }
    display();
  };

  return {
    clear,
    image: (image: keyof typeof matrixImages) => showPattern(matrixImages[image]),
    play,
    read(node: Reader, values: ChannelValue[]): ChannelValue | Promise<number> {
      const [r, g, b] = values.map(Number);
      switch (node.op) {
        case "brightness": return runtime.light();
        case "tempo": return bpm;
        case "rgb": return clamp(r, 0, 255) * 65536 + clamp(g, 0, 255) * 256 + clamp(b, 0, 255);
        case "acceleration": return values[0] === "z" ? 1 : 0;
        case "temperature": return 25;
        case "buttonCount": return 0;
        case "gesture": return values[0] === "face up";
        case "touch": case "shake": return false;
      }
    },
    async command(node: Command, values: ChannelValue[]) {
      const [a, b, c] = values.map(Number);
      switch (node.op) {
        case "displayNumber": case "displayText": await scrollText(String(values[0])); return;
        case "displayPattern": {
          const pattern = String(values[0]);
          if (!matrixPattern.test(pattern)) throw new ProgramError("Hình LED 5×5 không hợp lệ.", node.blockId);
          showPattern(pattern);
          return;
        }
        case "pixel": case "pixelOff":
          pixels[(clamp(b, 1, 5) - 1) * 5 + clamp(a, 1, 5) - 1] = node.op === "pixel" ? clamp(c, 0, 0xffffff) : 0;
          break;
        case "fill": pixels.fill(clamp(a, 0, 0xffffff)); break;
        case "graph": {
          const count = clamp(a / Math.max(1, b) * 25, 0, 25);
          for (let index = 0; index < pixels.length; index++) pixels[index] = (4 - Math.floor(index / 5)) * 5 + index % 5 < count ? 0x00ff00 : 0;
          break;
        }
        case "brightness": brightness = clamp(a, 0, 100); break;
        case "tone": await play(clamp(a, 100, 5000), clamp(b, 1, 1000)); return;
        case "note": {
          const note = String(values[0]).toUpperCase();
          if (!musicNote.test(note)) throw new ProgramError("Nốt nhạc không hợp lệ.", node.blockId);
          const octave = Number(note.at(-1));
          const semitone = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[note[0] as "A"];
          const midi = (octave + 1) * 12 + semitone + Number(note[1] === "#");
          await play(440 * 2 ** ((midi - 69) / 12), beatMs(b));
          return;
        }
        case "rest": await wait(beatMs(a)); return;
        case "melody": throw new ProgramError("Giai điệu tích hợp cần chạy trên Yolo:Bit.", node.blockId);
        case "stopMusic": runtime.tone?.(0, 0); return;
        case "tempo": ticks = clamp(a, 1, 16); bpm = clamp(b, 30, 300); return;
        case "resetMusic": ticks = 4; bpm = 120; return;
      }
      display();
    },
  };
}
