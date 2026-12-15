import { createCompilerService } from "../compiler.service";
import { compilerEnvironment } from "./compiler-environment";
import { espIdfAdapter } from "./espidf.service";
import { createFirmwareCache } from "./firmware-cache.service";
import { platformIoAdapter } from "./platformio.service";
import { linuxAdapters } from "./linux-toolchain";

export function createFirmwareCompiler(projectRoot: string, timeoutMs: number, signal: AbortSignal) {
  const config = {
    ...compilerEnvironment({ ...process.env, KIDO_COMPILER_ROOT: projectRoot }),
    timeoutMs,
    signal,
  };
  const adapters = process.platform === "linux" ? linuxAdapters(config) : {
    "esp-idf": espIdfAdapter(config),
    platformio: platformIoAdapter(config),
  };
  return createCompilerService(adapters, createFirmwareCache(config));
}
