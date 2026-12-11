import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { espIdfVersion } from "@/configs/compiler.config";
import type { CompilerAdapter } from "../compiler.service";
import type { CompilerEnvironment } from "./compiler-environment";
import { readFirmware } from "./firmware.service";
import { runPowerShell } from "./powershell";

export function espIdfAdapter(config: CompilerEnvironment): CompilerAdapter {
  let activation: Promise<NodeJS.ProcessEnv> | undefined;
  async function activate(onLine: (line: string) => void) {
    let environment: NodeJS.ProcessEnv | undefined;
    let malformed = false;
    const prefix = "KIDO_IDF_ENV:";
    await runPowerShell(config, join(config.projectRoot, "scripts", "esp-idf-environment.ps1"),
      ["-ExportEnvironment", "-ActivationRoot", config.espressifRoot, "-ActivationVersion", espIdfVersion], (line) => {
        if (!line.startsWith(prefix)) { onLine(line); return; }
        try { environment = JSON.parse(line.slice(prefix.length)); }
        catch { malformed = true; }
      });
    if (malformed || !environment?.IDF_PATH || !environment.IDF_PYTHON_ENV_PATH) throw new Error("Không kích hoạt được môi trường ESP-IDF.");
    return environment;
  }

  return async (source, target, onLine) => {
    const project = config.espIdfProject;
    const temporary = join(tmpdir(), `kido-idf-${randomUUID()}.cpp`);
    try {
      activation ??= activate(onLine).catch((error) => { activation = undefined; throw error; });
      const environment = await activation;
      await writeFile(temporary, source, { flag: "wx" });
      const args = ["-Source", temporary, "-Target", target, "-ReuseBuild", "-IdfVersion", espIdfVersion];
      if (config.espressifRoot) args.push("-EspressifRoot", config.espressifRoot);
      await runPowerShell(config, join(config.projectRoot, "scripts", "build-esp32-program.ps1"), args, onLine, environment);
      return await readFirmware(join(project, "build", `studio-${target}`), "flasher_args.json", target);
    } finally {
      await rm(temporary, { force: true }).catch(() => {});
    }
  };
}
