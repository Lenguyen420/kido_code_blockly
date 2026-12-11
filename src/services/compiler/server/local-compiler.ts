import "server-only";
import { createCompilerService } from "../compiler.service";
import { compilerEnvironment } from "./compiler-environment";
import { espIdfAdapter } from "./espidf.service";
import { createFirmwareCache } from "./firmware-cache.service";
import { platformIoAdapter } from "./platformio.service";

const globals = globalThis as typeof globalThis & { kidoLocalCompilerV4?: ReturnType<typeof createCompilerService> };

export function localCompiler() {
  if (globals.kidoLocalCompilerV4) return globals.kidoLocalCompilerV4;
  const environment = compilerEnvironment();
  return globals.kidoLocalCompilerV4 = createCompilerService({
    "esp-idf": espIdfAdapter(environment),
    platformio: platformIoAdapter(environment),
  }, createFirmwareCache(environment));
}
