import { createCompilerService } from "../compiler.service";
import { compilerEnvironment } from "./compiler-environment";
import { espIdfAdapter } from "./espidf.service";
import { createFirmwareCache } from "./firmware-cache.service";
import { platformIoAdapter } from "./platformio.service";

export function createFirmwareCompiler(projectRoot: string, timeoutMs: number, signal: AbortSignal) {
  const config = {
    ...compilerEnvironment({ ...process.env, KIDO_COMPILER_ROOT: projectRoot }),
    timeoutMs,
    signal,
  };
  return createCompilerService({
    "esp-idf": espIdfAdapter(config),
    platformio: platformIoAdapter(config),
  }, createFirmwareCache(config));
}
