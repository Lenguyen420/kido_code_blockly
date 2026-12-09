import { join, resolve } from "node:path";

export function compilerEnvironment(env = process.env, cwd = process.cwd()) {
  const projectRoot = resolve(cwd, env.KIDO_COMPILER_ROOT || ".");
  return {
    projectRoot,
    powerShell: env.KIDO_POWERSHELL_EXE || "powershell.exe",
    espIdfProject: join(/* turbopackIgnore: true */ projectRoot, "firmware", "esp32"),
    espressifRoot: env.KIDO_ESPRESSIF_ROOT || env.IDF_TOOLS_PATH,
    platformIoProject: resolve(projectRoot, "..", "esp32_Devkit_M1"),
    platformIoExecutable: env.KIDO_PIO_EXE,
  };
}

export type CompilerEnvironment = ReturnType<typeof compilerEnvironment>;
