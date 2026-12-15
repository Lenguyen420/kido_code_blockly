import { createHash, randomUUID } from "node:crypto";
import { mkdir, readFile, readdir, realpath, rename, rm, stat, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { z } from "zod";
import { espIdfVersion, pioEnvironments } from "@/configs/compiler.config";
import { firmwareImageSchema, type Esp32Board, type Esp32Compiler, type Esp32Target, type FirmwareImage } from "@/types/compiler.types";
import type { CompilerEnvironment } from "./compiler-environment";

const cachedImages = z.array(firmwareImageSchema).min(1);
const maxEntries = 24;
const cacheFormat = 3;

const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");
const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT";

async function fingerprintFile(path: string): Promise<[string, string | null]> {
  try { return [path, sha256(await readFile(path))]; }
  catch (error) { if (missing(error)) return [path, null]; throw error; }
}

async function inputTree(path: string, parents: ReadonlySet<string> = new Set()): Promise<string[]> {
  const resolved = await realpath(path).catch((error: unknown) => {
    if (missing(error)) return;
    throw error;
  });
  if (!resolved || parents.has(resolved)) return [];
  const ancestors = new Set([...parents, resolved]);
  const entries = await readdir(path, { withFileTypes: true }).catch((error: unknown) => {
    if (missing(error)) return [];
    throw error;
  });
  const files = await Promise.all(entries.filter(({ name }) =>
    !name.startsWith(".") && !/^kido_program(?:\.|-)/.test(name) && name !== "__pycache__")
    .map((entry) => {
      const child = join(path, entry.name);
      return entry.isDirectory() || entry.isSymbolicLink()
        ? stat(child).then((info) => info.isDirectory() ? inputTree(child, ancestors) : [child])
        : [child];
    }));
  return files.flat();
}

async function platformPackages(packages: string) {
  const names = await readdir(packages).catch((error: unknown) => {
    if (missing(error)) return [];
    throw error;
  });
  return names.flatMap((name) => [join(packages, name, "package.json"), join(packages, name, ".piopm")]);
}

async function buildInputs(config: CompilerEnvironment, compiler: Esp32Compiler, target: Esp32Target) {
  const idf = config.espIdfProject;
  const common = [
    join(idf, "sdkconfig.defaults"), join(idf, "kido-ota.csv"),
    join(config.projectRoot, "scripts", "esp32-ota-config.ps1"),
    join(config.projectRoot, "src", "configs", "compiler-targets.json"),
    join(config.projectRoot, "src", "services", "compiler", "server", "linux-toolchain.ts"),
    ...await inputTree(join(idf, "main")),
  ];
  if (compiler === "esp-idf") {
    return [...common, join(idf, "CMakeLists.txt"), join(idf, "dependencies.lock"),
      join(idf, "sdkconfig.defaults." + target),
      join(config.idfFramework, "tools", "cmake", "version.cmake"), join(config.idfFramework, "tools", "idf.py"),
      join(config.idfFramework, "version.txt"), join(config.idfFramework, "tools", "tools.json"),
      join(config.projectRoot, "scripts", "build-esp32-program.ps1"), join(config.projectRoot, "scripts", "esp-idf-environment.ps1"),
      ...await inputTree(join(idf, "components")), ...await inputTree(join(idf, "managed_components"))];
  }
  const pio = config.platformIoProject;
  const libdeps = config.platformIoLibdeps ? resolve(pio, config.platformIoLibdeps) : join(pio, ".pio", "libdeps");
  return [...common, resolve(pio, config.platformIoConfig || "platformio.ini"),
    join(pio, "CMakeLists.txt"), join(pio, "firmware-manifest.py"), join(pio, "dependencies.lock"),
    join(config.platformIoPlatforms, "espressif32", "platform.json"),
    join(config.platformIoCore, "penv", "Lib", "site-packages", "platformio", "__init__.py"),
    join(config.projectRoot, "scripts", "build-esp32-pio.ps1"),
    config.platformIoExecutable || join(config.platformIoCore, "penv", "Scripts", "pio.exe"),
    ...await platformPackages(config.platformIoPackages),
    ...await inputTree(join(libdeps, pioEnvironments[target])),
    ...(await Promise.all(["config", "include", "lib", "src", "managed_components"]
      .map((dir) => inputTree(join(pio, dir))))).flat()];
}

export function createFirmwareCache(config: CompilerEnvironment) {
  const directory = join(config.espIdfProject, "build", "firmware-cache-v1");
  return {
    async key(compiler: Esp32Compiler, board: Esp32Board, target: Esp32Target, source: string) {
      const files = [...new Set(await buildInputs(config, compiler, target))].sort();
      const inputs = await Promise.all(files.map(fingerprintFile));
      const sdkconfigPath = compiler === "esp-idf" ? join(config.espIdfProject, "build", `studio-${target}`, "sdkconfig")
        : join(config.platformIoProject, `sdkconfig.${pioEnvironments[target]}`);
      const [, sdkconfig] = await fingerprintFile(sdkconfigPath);
      const stable = sha256(JSON.stringify([process.platform, compiler, board, target, espIdfVersion, source, config.buildEnvironment, inputs]));
      return { digest: sha256(JSON.stringify([cacheFormat, stable, sdkconfig])), inputs: stable, sdkconfig };
    },
    async read(key: string): Promise<FirmwareImage[] | undefined> {
      try {
        const parsed = JSON.parse(await readFile(join(directory, key + ".json"), "utf8"));
        if (typeof parsed.data !== "string" || sha256(parsed.data) !== parsed.hash) return;
        const result = cachedImages.safeParse(JSON.parse(parsed.data));
        if (result.success) return result.data;
      } catch {}
    },
    async store(key: string, firmware: FirmwareImage[]) {
      await mkdir(directory, { recursive: true });
      const temporary = join(directory, randomUUID() + ".tmp");
      const data = JSON.stringify(firmware);
      try {
        await writeFile(temporary, JSON.stringify({ hash: sha256(data), data }), { flag: "wx" });
        await rename(temporary, join(directory, key + ".json"));
      } finally {
        await rm(temporary, { force: true });
      }
      const names = (await readdir(directory)).filter((name) => /^[a-f0-9]{64}\.json$/.test(name) && name !== key + ".json");
      const entries = await Promise.all(names.map(async (name) => ({
        name, time: await stat(join(directory, name)).then((info) => info.mtimeMs).catch(() => 0),
      })));
      await Promise.all(entries.toSorted((a, b) => b.time - a.time).slice(maxEntries - 1)
        .map(({ name }) => rm(join(directory, name), { force: true })));
    },
  };
}
