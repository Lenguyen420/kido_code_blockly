import { roverImport, roverStop } from "@/core/extensions/rover/adapter";
import { wait } from "@/core/runtime/interpreter";
import { MicroPythonRepl, type ReplTransport } from "./repl";
import { uploadMainProgram } from "./upload-main";

export type RoverBleProbe = "B02" | "B03" | "B04" | "B06";

const multiLineSource = 'import time, yolobit\nassert hasattr(yolobit, "pin0"), "Yolo:Bit API"\nprint("KIDO_START")\ntime.sleep_ms(500)\nprint("KIDO_END")';
const roverApiSource = 'from rover import rover\nassert callable(rover.forward) and callable(rover.stop), "Rover API"\nprint(dir(rover))';
const roverApiList = /^\[(?=.*['"]forward['"])(?=.*['"]stop['"]).*\]$/;

export function canRunRoverProbe(probe: RoverBleProbe, passed?: RoverBleProbe) {
  if (probe === "B02") return true;
  if (probe === "B03") return passed !== undefined;
  if (probe === "B04") return passed !== undefined && passed >= "B03";
  return passed !== undefined && passed >= "B04";
}

export async function runRoverBluetoothProbe(transport: ReplTransport, probe: RoverBleProbe, onPrompt: () => void) {
  switch (probe) {
    case "B02": return await runFriendly(transport, "print(123456)", ["123456"], 5_000, onPrompt);
    case "B03": return await runFriendly(transport, asCommand(multiLineSource), ["KIDO_START", "KIDO_END"], 8_000, onPrompt);
    case "B04": return await runFriendly(transport, asCommand(roverApiSource), [roverApiList], 8_000, onPrompt);
    case "B06": return await runRoverBluetoothProgram(transport, roverImport + "\n" + roverStop, 5_000, onPrompt);
  }
}

function asCommand(source: string) { return `exec(${JSON.stringify(source)})`; }

export const roverBleProgramLimit = 4096;

export async function uploadRoverBluetoothProgram(transport: ReplTransport, source: Uint8Array,
  onPrompt: () => void, refreshSession: () => Promise<void>) {
  const repl = new MicroPythonRepl(transport);
  try {
    await repl.interrupt();
    await repl.enter(4_000, false);
    onPrompt();
    await uploadMainProgram(repl, source, { beforeCommand: refreshSession });
    return ["main.py"];
  } finally {
    try { await repl.leave(); }
    finally { repl.dispose(); }
  }
}

export function runRoverBluetoothProgram(transport: ReplTransport, source: string, timeout: number, onPrompt: () => void) {
  const marker = "KIDO_" + crypto.randomUUID();
  const command = asCommand(source + "\nprint(" + JSON.stringify(marker) + ")\n");
  if (new TextEncoder().encode(command).byteLength > roverBleProgramLimit) {
    throw new Error("Chương trình vượt giới hạn 4 KB qua Bluetooth. Rút gọn chương trình hoặc dùng USB.");
  }
  return runFriendly(transport, command, [marker], timeout, onPrompt);
}

async function runFriendly(transport: ReplTransport, command: string, expected: readonly (string | RegExp)[], timeout: number, onPrompt: () => void) {
  const repl = new MicroPythonRepl(transport);
  try {
    await repl.openFriendly(4_000);
    onPrompt();
    // Allow a delayed banner or prompt from the board to finish before writing the command.
    await wait(200, transport.signal);
    return await repl.executeFriendly(command, expected, timeout);
  } finally {
    repl.dispose();
  }
}
