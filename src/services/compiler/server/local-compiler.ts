import "server-only";
import { createCompilerService } from "../compiler.service";
import { compilerEnvironment } from "./compiler-environment";
import { espIdfAdapter } from "./espidf.service";
import { platformIoAdapter } from "./platformio.service";

const globals = globalThis as typeof globalThis & { kidoLocalCompiler?: ReturnType<typeof createCompilerService> };

export function localCompiler() {
  if (globals.kidoLocalCompiler) return globals.kidoLocalCompiler;
  const environment = compilerEnvironment();
  return globals.kidoLocalCompiler = createCompilerService({
    "esp-idf": espIdfAdapter(environment),
    platformio: platformIoAdapter(environment),
  });
}
