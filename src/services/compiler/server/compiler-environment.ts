import { delimiter, join, resolve } from "node:path";
import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { espIdfVersion } from "@/configs/compiler.config";

export function compilerEnvironment(env: Record<string, string | undefined> = process.env, cwd = process.cwd()) {
  const projectRoot = resolve(cwd, env.KIDO_COMPILER_ROOT || ".");
  const espressifRoot = env.KIDO_ESPRESSIF_ROOT || env.IDF_TOOLS_PATH || join(env.SystemDrive ? env.SystemDrive + "/" : "C:/", "Espressif");
  const platformIoCore = env.PLATFORMIO_CORE_DIR || join(homedir(), ".platformio");
  const platformIoExecutable = env.KIDO_PIO_EXE || (env.Path || env.PATH || "").split(delimiter).filter(Boolean)
    .flatMap((dir) => ["pio.exe", "platformio.exe"].map((name) => join(dir.replace(/^"|"$/g, ""), name))).find(existsSync);
  return {
    projectRoot,
    powerShell: env.KIDO_POWERSHELL_EXE || join(env.SystemRoot || "C:/Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe"),
    espIdfProject: join(/* turbopackIgnore: true */ projectRoot, "firmware", "esp32"),
    espressifRoot,
    idfFramework: env.IDF_PATH || join(espressifRoot, "frameworks", `esp-idf-v${espIdfVersion}`),
    platformIoProject: resolve(projectRoot, "..", "esp32_Devkit_M1"),
    platformIoExecutable,
    platformIoCore,
    platformIoPackages: env.PLATFORMIO_PACKAGES_DIR || join(platformIoCore, "packages"),
    platformIoPlatforms: env.PLATFORMIO_PLATFORMS_DIR || join(platformIoCore, "platforms"),
    platformIoLibdeps: env.PLATFORMIO_LIBDEPS_DIR,
    platformIoConfig: env.PLATFORMIO_PROJECT_CONF,
    buildEnvironment: ["IDF_TOOLS_PATH", "IDF_PYTHON_ENV_PATH", "IDF_CCACHE_ENABLE", "PLATFORMIO_BUILD_FLAGS",
      "PLATFORMIO_PROJECT_CONF", "PLATFORMIO_LIBDEPS_DIR", "PLATFORMIO_PACKAGES_DIR", "PLATFORMIO_PLATFORMS_DIR",
      "PLATFORMIO_EXTRA_SCRIPTS", "CC", "CXX", "CFLAGS", "CXXFLAGS", "LDFLAGS"].map((name) => [name, env[name]]),
  };
}

export type CompilerEnvironment = ReturnType<typeof compilerEnvironment> & { timeoutMs?: number; signal?: AbortSignal };
