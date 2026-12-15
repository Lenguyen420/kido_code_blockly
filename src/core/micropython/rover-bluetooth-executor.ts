import { roverImport, roverStop } from "@/core/extensions/rover/adapter";
import { wait } from "@/core/runtime/interpreter";
import { MicroPythonRepl, type ReplTransport } from "./repl";
import { uploadVerifiedMainProgram } from "./upload-main";

export type RoverBleProbe = "B02" | "B03" | "B04" | "B06";
export interface RoverBleTransport extends ReplTransport {
  repl: { mode?: "raw" | "friendly" };
}

type Execute = MicroPythonRepl["execute"];
export const roverBleProgramLimit = 4096;

const probeCommands = {
  B02: ["print(123456)", "123456"],
  B03: ['import yolobit\nprint("KIDO_YOLOBIT_READY")', "KIDO_YOLOBIT_READY"],
  B04: ['from rover import rover\nassert callable(rover.forward) and callable(rover.stop), "Rover API"\nprint("KIDO_ROVER_READY")', "KIDO_ROVER_READY"],
};

export function runRoverBluetoothProbe(transport: RoverBleTransport, probe: RoverBleProbe, onPrompt: () => void) {
  if (probe === "B06") return runRoverBluetoothProgram(transport, roverImport + "\n" + roverStop, 5_000, onPrompt);
  const [source, marker] = probeCommands[probe];
  return withRepl(transport, onPrompt, (execute) => executeConfirmed(execute, source, marker, 5_000));
}

export function uploadRoverBluetoothProgram(transport: RoverBleTransport, source: Uint8Array, onPrompt: () => void,
  refreshSession: () => Promise<void>, pace: { fast: boolean; onBackoff: () => void }) {
  return withRepl(transport, onPrompt, async (execute, reopen) => {
    await uploadVerifiedMainProgram({ execute }, source, {
      signal: transport.signal, beforeCommand: refreshSession, reopen,
      fast: pace.fast && transport.repl.mode === "raw", onBackoff: pace.onBackoff,
    });
    return ["main.py"];
  });
}

export function runRoverBluetoothProgram(transport: RoverBleTransport, source: string, timeout: number, onPrompt: () => void) {
  const marker = token();
  const program = source + "\nprint(" + JSON.stringify(marker) + ")\n";
  if (new TextEncoder().encode(program).length > roverBleProgramLimit) {
    throw new Error("Chương trình vượt giới hạn 4 KB để chạy thử Bluetooth. Hãy dùng USB hoặc nạp vào bo.");
  }
  return withRepl(transport, onPrompt, (execute) => executeConfirmed(execute, program, marker, timeout));
}

function token() { return "KIDO_" + crypto.randomUUID(); }

async function executeConfirmed(execute: Execute, source: string, marker: string, timeout: number) {
  const { stdout, stderr } = await execute(source, timeout);
  if (stderr.trim()) throw new Error(stderr.trim());
  if (!stdout.split(/[\r\n]+/).some((line) => line.trim() === marker)) throw new Error("Bo chưa xác nhận thực thi chương trình.");
  return [marker];
}

async function withRepl(transport: RoverBleTransport, onPrompt: () => void,
  run: (execute: Execute, reopen: () => Promise<void>) => Promise<string[]>) {
  const repl = new MicroPythonRepl(transport);
  const reopen = async () => {
    if (transport.repl.mode !== "friendly") {
      // OhStem sends Ctrl+C and enters Raw REPL directly. Some BLE builds only expose Friendly REPL.
      await repl.interrupt();
      await repl.interrupt();
      try {
        await repl.enter(2_500, false, false);
        transport.repl.mode = "raw";
        return;
      } catch (error) {
        if (transport.signal.aborted || !(error instanceof DOMException) || error.name !== "TimeoutError") throw error;
        transport.repl.mode = undefined;
      }
    }
    await repl.interrupt();
    await repl.openFriendly(4_000);
    transport.repl.mode = "friendly";
    await wait(150, transport.signal);
  };
  try {
    await reopen();
    onPrompt();
    return await run(async (source, timeout, cancel) => {
      if (transport.repl.mode === "raw") return repl.execute(source.replace(/\r?\n/g, "\r"), timeout, cancel);
      const marker = token();
      const command = `exec(${JSON.stringify(source + "\nprint(" + JSON.stringify(marker) + ")\n")})`;
      const stdout = await repl.executeFriendly(command, [marker], timeout, true);
      return { stdout: stdout.join("\n"), stderr: "" };
    }, reopen);
  } finally {
    try { await repl.leave(); }
    finally { repl.dispose(); }
  }
}
