import { randomUUID } from "node:crypto";
import { rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { espIdfVersion } from "@/configs/compiler.config";
import type { CompilerAdapter } from "../compiler.service";
import type { CompilerEnvironment } from "./compiler-environment";
import { readFirmware } from "./firmware.service";
import { runPowerShell } from "./powershell";

export function espIdfAdapter(config: CompilerEnvironment): CompilerAdapter {
  return async (source, target, onLine) => {
    const project = config.espIdfProject;
    const temporary = join(project, "main", `.kido-program-${randomUUID()}.tmp`);
    const destination = join(project, "main", "kido_program.cpp");
    try {
      await writeFile(temporary, source, { flag: "wx" });
      await rename(temporary, destination);
      const args = ["-Source", destination, "-Target", target, "-ReuseBuild", "-IdfVersion", espIdfVersion];
      if (config.espressifRoot) args.push("-EspressifRoot", config.espressifRoot);
      await runPowerShell(config, join(config.projectRoot, "scripts", "build-esp32-program.ps1"), args, onLine);
      return await readFirmware(join(project, "build", `studio-${target}`), "flasher_args.json", target);
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
  };
}
