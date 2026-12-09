import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pioEnvironments } from "@/configs/compiler.config";
import type { CompilerAdapter } from "../compiler.service";
import type { CompilerEnvironment } from "./compiler-environment";
import { readFirmware } from "./firmware.service";
import { runPowerShell } from "./powershell";

export function platformIoAdapter(config: CompilerEnvironment): CompilerAdapter {
  return async (source, target, onLine) => {
    const temporary = join(tmpdir(), `kido-pio-${randomUUID()}.cpp`);
    try {
      await writeFile(temporary, source, { flag: "wx" });
      const args = ["-Source", temporary, "-Target", target];
      if (config.platformIoExecutable) args.push("-PlatformIoExecutable", config.platformIoExecutable);
      await runPowerShell(config, join(config.projectRoot, "scripts", "build-esp32-pio.ps1"), args, onLine);
      return await readFirmware(join(config.platformIoProject, ".pio", "build", pioEnvironments[target]), "kido-flash.json", target);
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
  };
}
